import type { OrderStatus } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { canTransition } from "@/lib/order-state-machine"
import { isZpayConfigured, refundZpayOrder } from "@/lib/zpay"
import { cancelOrderCommissions } from "@/lib/domains/distributors"
import type { CancelManualOrderInput } from "@/lib/validations/order"

/**
 * Admin cancellation of a paid-but-unfulfilled MANUAL order.
 *
 * Paid orders are ALWAYS refunded through the payment provider (z-pay) — there is
 * no "refunded offline" option: if the provider refund does not succeed, the order
 * is not cancelled. Zero-amount orders have nothing to refund and go to CLOSED.
 *
 * One call does everything the cancel needs, in this order:
 *   1. validate state
 *   2. paid orders: refund via z-pay — OUTSIDE the transaction (never hold a tx
 *      across a network call). Provider failure aborts with the order untouched.
 *   3. transaction: guarded status flip, write OrderCancellation, optional restock,
 *      defensive commission cancel
 *
 * The caller sends the buyer email after this resolves (fire-and-forget).
 *
 * Design: docs/superpowers/specs/2026-12-18-manual-order-cancel-design.md
 */

export const CANCELLABLE_STATUSES = ["AWAITING_FULFILLMENT", "PROCESSING"] as const satisfies ReadonlyArray<OrderStatus>

export type CancelManualOrderResult =
    | { ok: true; status: "REFUNDED" | "CLOSED"; alreadyCancelled?: boolean }
    | {
          ok: false
          code:
              | "NOT_FOUND"
              | "NOT_MANUAL"
              | "INVALID_STATE"
              | "ONLINE_REFUND_UNAVAILABLE"
              | "PROVIDER_UNAVAILABLE"
              | "PROVIDER_REJECTED"
              | "CONCURRENT_CHANGE"
              | "REFUNDED_BUT_DB_FAILED"
          message: string
      }

class ConcurrentChangeError extends Error {
    constructor() {
        super("Order no longer in a cancellable state")
        this.name = "ConcurrentChangeError"
    }
}

function isUniqueViolation(err: unknown): boolean {
    return !!err && typeof err === "object" && "code" in err && (err as { code?: unknown }).code === "P2002"
}

export async function cancelManualOrder(args: {
    orderId: string
    operatorId: string
    input: CancelManualOrderInput
}): Promise<CancelManualOrderResult> {
    const { orderId, operatorId, input } = args

    const order = await prisma.order.findUnique({
        where: { id: orderId },
        include: {
            product: { select: { productType: true, inventoryTracked: true } },
            cancellation: { select: { id: true } },
        },
    })
    if (!order || !order.product) return { ok: false, code: "NOT_FOUND", message: "订单不存在" }

    // Idempotent: a retry after a committed cancel (lost response, double click) is a
    // no-op success. The provider is NOT called again.
    if (order.cancellation && (order.status === "REFUNDED" || order.status === "CLOSED")) {
        return { ok: true, status: order.status, alreadyCancelled: true }
    }

    if (order.product.productType !== "MANUAL") {
        return { ok: false, code: "NOT_MANUAL", message: "仅人工发货订单支持取消" }
    }

    const fromStatus = order.status
    if (!(CANCELLABLE_STATUSES as ReadonlyArray<OrderStatus>).includes(fromStatus)) {
        return { ok: false, code: "INVALID_STATE", message: "仅待发货 / 处理中的订单可以取消" }
    }

    const amount = Number(order.amount)
    const isFree = !(amount > 0)
    const refundMethod: "ONLINE" | "NONE" = isFree ? "NONE" : "ONLINE"

    const targetStatus: "REFUNDED" | "CLOSED" = isFree ? "CLOSED" : "REFUNDED"
    if (!canTransition(fromStatus, targetStatus, "MANUAL")) {
        return { ok: false, code: "INVALID_STATE", message: "当前状态不允许取消" }
    }

    const money = amount.toFixed(2)

    if (refundMethod === "ONLINE") {
        if (!isZpayConfigured()) {
            return {
                ok: false,
                code: "ONLINE_REFUND_UNAVAILABLE",
                message: "未配置在线退款渠道，已付款订单无法取消",
            }
        }
        const result = await refundZpayOrder(order.orderNo, money)
        if (result === null) {
            return { ok: false, code: "PROVIDER_UNAVAILABLE", message: "退款请求失败，订单未取消，请稍后重试" }
        }
        if (!result.ok) {
            return {
                ok: false,
                code: "PROVIDER_REJECTED",
                message: `支付渠道拒绝退款：${result.message ?? "未知原因"}。订单未取消`,
            }
        }
    }

    const restock =
        input.restock && order.product.inventoryTracked === true && order.variantId !== null

    try {
        await prisma.$transaction(async (tx) => {
            // Concurrency guard against a racing fulfill / take / second cancel: only the
            // caller that flips the status out of a cancellable state does the rest.
            const upd = await tx.order.updateMany({
                where: { id: orderId, status: { in: [...CANCELLABLE_STATUSES] } },
                data: {
                    status: targetStatus,
                    ...(targetStatus === "REFUNDED" && { refundedAt: new Date() }),
                },
            })
            if (upd.count === 0) throw new ConcurrentChangeError()

            await tx.orderCancellation.create({
                data: {
                    orderId,
                    reason: input.reason,
                    buyerNote: input.buyerNote || null,
                    internalNote: input.internalNote || null,
                    refundMethod,
                    refundAmount: isFree ? 0 : order.amount,
                    restocked: restock,
                    notifyBuyer: input.notifyBuyer,
                    fromStatus,
                    cancelledBy: operatorId,
                },
            })

            if (restock && order.variantId) {
                await tx.productVariant.update({
                    where: { id: order.variantId },
                    data: { stockQuantity: { increment: 1 } },
                })
            }

            // MANUAL commissions are only created on COMPLETED, so this is normally a
            // no-op — kept so a cancelled order can never leave live commissions behind.
            await cancelOrderCommissions(orderId, tx)
        })
    } catch (err) {
        const concurrent = err instanceof ConcurrentChangeError || isUniqueViolation(err)
        if (refundMethod === "ONLINE") {
            // Money is already back with the buyer; the order did not flip. Loud log + an
            // actionable message so ops can reconcile this specific order.
            console.error(
                "[cancel-manual-order] provider refund SUCCEEDED but local cancel FAILED — manual reconciliation needed",
                { orderId, orderNo: order.orderNo, money, concurrent, error: err },
            )
            return {
                ok: false,
                code: "REFUNDED_BUT_DB_FAILED",
                message: concurrent
                    ? `订单状态已被并发修改（可能已发货或已被取消），但本次在线退款已完成。请立即核对订单 ${order.orderNo}。`
                    : `在线退款已完成，但订单状态更新失败。请记录订单号 ${order.orderNo} 并联系技术处理。`,
            }
        }
        if (concurrent) {
            return { ok: false, code: "CONCURRENT_CHANGE", message: "订单状态已变更（可能已发货或已被取消），请刷新后重试" }
        }
        throw err
    }

    console.warn("[admin/order-cancelled]", {
        orderId,
        orderNo: order.orderNo,
        operatorId,
        fromStatus,
        targetStatus,
        reason: input.reason,
        refundMethod,
        restocked: restock,
        at: new Date().toISOString(),
    })

    return { ok: true, status: targetStatus }
}
