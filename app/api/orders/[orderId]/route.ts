import { completePendingOrder } from "@/lib/complete-pending-order"
import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAdminSession } from "@/lib/auth-guard"
import { updateOrderStatusSchema } from "@/lib/validations/order"
import { canTransition } from "@/lib/order-state-machine"
import { unauthorized, notFound, invalidJsonBody, validationError, conflict, internalServerError } from "@/lib/api-response"

const PAID_MANUAL_CLOSE_MESSAGE = "已付款的人工发货订单请使用「取消订单」，以便退款并记录原因"

function isPaidUnfulfilled(status: string): boolean {
    return status === "AWAITING_FULFILLMENT" || status === "PROCESSING"
}

function mapOrderToResponse(order: {
    id: string
    orderNo: string
    email: string
    quantity: number
    amount: unknown
    status: string
    paidAt: Date | null
    createdAt: Date
    productNameSnapshot?: string | null
    product: {
        id: string
        name: string
        price: unknown
    }
    cards: {
        status: string
    }[]
}) {
    const cardsCount = order.cards.length
    const reservedCardsCount = order.cards.filter((c) => c.status === "RESERVED").length
    const soldCardsCount = order.cards.filter((c) => c.status === "SOLD").length

    return {
        id: order.id,
        orderNo: order.orderNo,
        email: order.email,
        product: {
            id: order.product.id,
            name: order.productNameSnapshot ?? order.product.name,
            price: Number(order.product.price),
        },
        quantity: order.quantity,
        amount: Number(order.amount),
        status: order.status,
        paidAt: order.paidAt,
        createdAt: order.createdAt,
        cardsCount,
        reservedCardsCount,
        soldCardsCount,
    }
}

export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ orderId: string }> }
) {
    const session = await getAdminSession()
    if (!session) {
        return unauthorized()
    }

    const { orderId } = await params
    const order = await prisma.order.findUnique({
        where: { id: orderId },
        include: {
            product: {
                select: {
                    id: true,
                    name: true,
                    price: true,
                },
            },
            cards: {
                select: {
                    status: true,
                },
            },
        },
    })

    if (!order) {
        return notFound("Order not found")
    }

    return NextResponse.json(mapOrderToResponse(order))
}

export async function PATCH(
    request: NextRequest,
    { params }: { params: Promise<{ orderId: string }> }
) {
    const session = await getAdminSession()
    if (!session) {
        return unauthorized()
    }

    const { orderId } = await params
    let body: unknown
    try {
        body = await request.json()
    } catch {
        return invalidJsonBody()
    }

    const parsed = updateOrderStatusSchema.safeParse(body)
    if (!parsed.success) {
        return validationError(parsed.error.flatten())
    }

    const { status: nextStatus } = parsed.data

    const existing = await prisma.order.findUnique({
        where: { id: orderId },
        include: {
            product: { select: { id: true, productType: true, name: true, price: true, inventoryTracked: true } },
            cards: { select: { id: true, status: true } },
        },
    })
    if (!existing) {
        return notFound("Order not found")
    }
    const currentStatus = existing.status
    const productType = existing.product?.productType ?? "NORMAL"
    if (currentStatus === nextStatus) {
        const unchanged = await prisma.order.findUnique({
            where: { id: orderId },
            include: {
                product: { select: { id: true, name: true, price: true } },
                cards: { select: { status: true } },
            },
        })
        if (!unchanged) return notFound("Order not found")
        return NextResponse.json(mapOrderToResponse(unchanged))
    }
    // Paid MANUAL orders must be cancelled through POST /api/admin/orders/[id]/cancel
    // so the refund, reason and notes are recorded; refunds of completed orders go
    // through POST /api/admin/orders/[id]/refund. This generic endpoint does neither.
    if (nextStatus === "CLOSED" && isPaidUnfulfilled(currentStatus)) {
        return conflict(PAID_MANUAL_CLOSE_MESSAGE)
    }
    if (nextStatus === "REFUNDED") {
        return conflict("请使用订单的「退款」或「取消订单」功能")
    }
    if (!canTransition(currentStatus, nextStatus, productType)) {
        return conflict("Invalid status transition")
    }

    if (currentStatus === "PENDING" && nextStatus === "COMPLETED") {
        const result = await completePendingOrder(existing.orderNo)
        if (!result.done) {
            return conflict(result.error ?? "Could not complete order")
        }
    } else if (nextStatus === "CLOSED") {
        try {
            await prisma.$transaction(async (tx) => {
                await tx.order.update({
                    where: { id: existing.id },
                    data: { status: "CLOSED" },
                })
                if (currentStatus === "PENDING") {
                    await tx.card.updateMany({
                        where: { orderId: existing.id, status: "RESERVED" },
                        data: { status: "UNSOLD", orderId: null },
                    })
                }
            })
        } catch {
            return internalServerError()
        }
    }

    const updated = await prisma.order.findUnique({
        where: { id: orderId },
        include: {
            product: {
                select: {
                    id: true,
                    name: true,
                    price: true,
                },
            },
            cards: {
                select: {
                    status: true,
                },
            },
        },
    })

    if (!updated) {
        return notFound("Order not found")
    }

    if (nextStatus === "COMPLETED") {
        console.warn("[admin/order-completed]", {
            orderId,
            orderNo: updated.orderNo,
            adminUserId: session.user?.id,
            adminUserEmail: session.user?.email,
            at: new Date().toISOString(),
        })
    }
    if (nextStatus === "CLOSED") {
        console.warn("[admin/order-closed]", {
            orderId,
            orderNo: updated.orderNo,
            adminUserId: session.user?.id,
            adminUserEmail: session.user?.email,
            at: new Date().toISOString(),
        })
    }

    return NextResponse.json(mapOrderToResponse(updated))
}

export async function DELETE(
    _request: NextRequest,
    { params }: { params: Promise<{ orderId: string }> }
) {
    const session = await getAdminSession()
    if (!session) {
        return unauthorized()
    }

    const { orderId } = await params
    try {
        await prisma.$transaction(async (tx) => {
            const existing = await tx.order.findUnique({
                where: { id: orderId },
                include: {
                    product: { select: { productType: true, inventoryTracked: true } },
                    cards: {
                        select: {
                            id: true,
                            status: true,
                        },
                    },
                },
            })

            if (!existing) {
                throw new Error("ORDER_NOT_FOUND")
            }

            // We choose to soft-close the order instead of hard-deleting it.
            if (existing.status === "COMPLETED") {
                throw new Error("CANNOT_CLOSE_COMPLETED_ORDER")
            }
            // Paid MANUAL orders go through the cancel flow (refund + audit record);
            // REFUNDED is terminal and must not be overwritten to CLOSED.
            if (isPaidUnfulfilled(existing.status)) {
                throw new Error("USE_CANCEL_FLOW")
            }
            if (existing.status === "REFUNDED") {
                throw new Error("CANNOT_CLOSE_REFUNDED_ORDER")
            }
            if (existing.status !== "CLOSED") {
                await tx.order.update({
                    where: { id: existing.id },
                    data: {
                        status: "CLOSED",
                    },
                })
            }

            if (existing.status === "PENDING") {
                await tx.card.updateMany({
                    where: {
                        orderId: existing.id,
                        status: "RESERVED",
                    },
                    data: {
                        status: "UNSOLD",
                        orderId: null,
                    },
                })
            }

        })
    } catch (error) {
        if (error instanceof Error && error.message === "ORDER_NOT_FOUND") {
            return notFound("Order not found")
        }
        if (error instanceof Error && error.message === "CANNOT_CLOSE_COMPLETED_ORDER") {
            return conflict("Cannot close a completed order")
        }
        if (error instanceof Error && error.message === "USE_CANCEL_FLOW") {
            return conflict(PAID_MANUAL_CLOSE_MESSAGE)
        }
        if (error instanceof Error && error.message === "CANNOT_CLOSE_REFUNDED_ORDER") {
            return conflict("Cannot close a refunded order")
        }

        return internalServerError()
    }

    const order = await prisma.order.findUnique({
        where: { id: orderId },
        include: {
            product: {
                select: {
                    id: true,
                    name: true,
                    price: true,
                },
            },
            cards: {
                select: {
                    status: true,
                },
            },
        },
    })

    if (!order) {
        return notFound("Order not found")
    }

    return NextResponse.json(mapOrderToResponse(order))
}

export const runtime = "nodejs"

