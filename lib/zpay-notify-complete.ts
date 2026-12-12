import { prisma } from "@/lib/prisma"
import { verifyZpayNotifySign } from "@/lib/zpay"
import { completePendingOrder } from "@/lib/complete-pending-order"

/**
 * Process Zpay notify/return params: verify sign, match order and amount, idempotent complete.
 * Used by POST /api/payment/zpay/notify (async notify) and by pay-return page (sync return_url).
 * Returns { ok: true } when we should respond success (order completed or already completed);
 * { ok: false } when we should respond failure (bad sign, order not found, amount mismatch, etc).
 *
 * Sign verification uses the z-pay key from env config.
 */
export async function processZpayNotifyAndComplete(
    postData: Record<string, unknown>,
): Promise<{ ok: boolean }> {
    const outTradeNo = postData.out_trade_no as string | undefined
    const totalAmount =
        (postData.money as string | undefined) ?? (postData.total_fee as string | undefined)
    const tradeStatus = (postData.trade_status as string | undefined) ?? (postData.status as string | undefined)

    if (!outTradeNo || !totalAmount) {
        console.warn("[payment-notify] zpay orderNo=%s status=rejected reason=missing_params", outTradeNo ?? "")
        return { ok: false }
    }

    if (!verifyZpayNotifySign(postData)) {
        console.warn("[payment-notify] zpay orderNo=%s status=rejected reason=bad_sign", outTradeNo)
        return { ok: false }
    }

    const order = await prisma.order.findFirst({
        where: { orderNo: outTradeNo },
        include: {
            product: { select: { name: true } },
            cards: { select: { id: true, status: true } },
        },
    })

    const isSuccess =
        tradeStatus === "TRADE_SUCCESS" ||
        tradeStatus === "TRADE_FINISHED" ||
        tradeStatus === "success"
    if (!isSuccess) {
        return { ok: true }
    }

    if (!order) {
        console.warn("[payment-notify] zpay orderNo=%s status=rejected reason=order_not_found", outTradeNo)
        return { ok: false }
    }

    const orderAmountStr = (Math.round(Number(order.amount) * 100) / 100).toFixed(2)
    const notifyAmountStr = Number(totalAmount).toFixed(2)
    if (orderAmountStr !== notifyAmountStr) {
        console.warn(
            "[payment-notify] zpay orderNo=%s status=rejected reason=amount_mismatch order=%s notify=%s",
            outTradeNo,
            orderAmountStr,
            notifyAmountStr,
        )
        return { ok: false }
    }

    if (order.status === "COMPLETED") {
        console.info("[payment-notify] zpay orderNo=%s amount=%s status=already_completed", outTradeNo, orderAmountStr)
        return { ok: true }
    }
    if (order.status !== "PENDING") {
        console.warn("[payment-notify] zpay orderNo=%s status=skipped order_status=%s", outTradeNo, order.status)
        return { ok: true }
    }

    console.info("[payment-notify] zpay orderNo=%s amount=%s status=completing", outTradeNo, orderAmountStr)
    const result = await completePendingOrder(outTradeNo)
    if (!result.done) {
        console.warn("[payment-notify] zpay orderNo=%s status=not_completed error=%s", outTradeNo, result.error)
    }
    return { ok: true }
}
