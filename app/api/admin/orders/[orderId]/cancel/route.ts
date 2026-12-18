import { NextRequest, NextResponse } from "next/server"
import { getAdminSession } from "@/lib/auth-guard"
import { cancelManualOrder, type CancelManualOrderResult } from "@/lib/cancel-manual-order"
import { sendOrderCancelledEmail } from "@/lib/order-cancelled-email"
import { cancelManualOrderSchema } from "@/lib/validations/order"
import {
    unauthorized,
    conflict,
    notFound,
    badRequest,
    invalidJsonBody,
    validationError,
    internalServerError,
    serviceUnavailable,
} from "@/lib/api-response"

/**
 * POST /api/admin/orders/[orderId]/cancel
 *
 * Cancel a paid-but-unfulfilled MANUAL order (AWAITING_FULFILLMENT / PROCESSING):
 * refund through z-pay (原路退款 — the only option for paid orders; the order is
 * only cancelled once the refund succeeds), optional restock, write an
 * OrderCancellation audit row with reason + notes, then email the buyer.
 *
 * Body: cancelManualOrderSchema (lib/validations/order.ts)
 * Response: { ok: true, status: "REFUNDED" | "CLOSED", alreadyCancelled?: true }
 */
export async function POST(request: NextRequest, ctx: { params: Promise<{ orderId: string }> }) {
    const session = await getAdminSession()
    if (!session) return unauthorized()

    let body: unknown
    try {
        body = await request.json()
    } catch {
        return invalidJsonBody()
    }

    const parsed = cancelManualOrderSchema.safeParse(body)
    if (!parsed.success) return validationError(parsed.error.flatten().fieldErrors)

    const { orderId } = await ctx.params

    let result: CancelManualOrderResult
    try {
        result = await cancelManualOrder({ orderId, operatorId: session.user.id, input: parsed.data })
    } catch (err) {
        console.error("[cancel-manual-order]", err)
        return internalServerError()
    }

    if (!result.ok) {
        switch (result.code) {
            case "NOT_FOUND":
                return notFound(result.message)
            case "PROVIDER_UNAVAILABLE":
                return serviceUnavailable(result.message)
            case "PROVIDER_REJECTED":
                return badRequest(result.message)
            case "REFUNDED_BUT_DB_FAILED":
                return internalServerError(result.message)
            default:
                return conflict(result.message)
        }
    }

    if (!result.alreadyCancelled) {
        // Fire-and-forget: must run AFTER the transaction commits, never inside it.
        sendOrderCancelledEmail(orderId).catch((e) => console.error("[order-cancelled-email]", e))
    }

    return NextResponse.json({
        ok: true,
        status: result.status,
        ...(result.alreadyCancelled && { alreadyCancelled: true }),
    })
}
