import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAdminSession } from "@/lib/auth-guard"
import { assertTransition, InvalidTransitionError } from "@/lib/order-state-machine"
import { unauthorized, conflict, notFound, internalServerError } from "@/lib/api-response"

export async function POST(_request: NextRequest, ctx: { params: Promise<{ orderId: string }> }) {
    const session = await getAdminSession()
    if (!session) return unauthorized()

    const { orderId } = await ctx.params
    const order = await prisma.order.findUnique({
        where: { id: orderId },
        include: { product: { select: { productType: true } } },
    })
    if (!order) return notFound("Order not found")
    if (!order.product) return internalServerError()

    try {
        assertTransition(order.status, "PROCESSING", order.product.productType)
    } catch (err) {
        if (err instanceof InvalidTransitionError) return conflict(err.message)
        throw err
    }

    // Guarded flip: if the order was cancelled/fulfilled after our read, don't resurrect it.
    const upd = await prisma.order.updateMany({
        where: { id: orderId, status: "AWAITING_FULFILLMENT" },
        data: { status: "PROCESSING" },
    })
    if (upd.count === 0) return conflict("订单状态已变更，请刷新后查看")
    return NextResponse.json({ ok: true })
}
