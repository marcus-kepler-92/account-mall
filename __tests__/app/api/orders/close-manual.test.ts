/**
 * Generic close-order API vs. paid MANUAL orders
 *
 * Paid-but-unfulfilled MANUAL orders (AWAITING_FULFILLMENT / PROCESSING) must be
 * cancelled through POST /api/admin/orders/[id]/cancel so the refund, reason and
 * notes are recorded. The generic PATCH { status: "CLOSED" } and DELETE soft-close
 * endpoints therefore reject them with 409 and touch nothing.
 *
 * - PATCH/DELETE MANUAL AWAITING_FULFILLMENT / PROCESSING → 409, no transaction
 * - PATCH → REFUNDED                                       → 409 (use refund/cancel)
 * - PATCH COMPLETED → CLOSED                               → 409 (illegal transition)
 * - DELETE REFUNDED                                        → 409 (terminal)
 * - DELETE NORMAL PENDING                                  → still closes + unreserves cards
 */
import { type NextRequest } from "next/server"
import { PATCH, DELETE } from "@/app/api/orders/[orderId]/route"
import { prismaMock } from "../../../__mocks__/prisma"

jest.mock("@/lib/prisma", () => {
    const { prismaMock } = require("../../../__mocks__/prisma")
    return { __esModule: true, prisma: prismaMock }
})

jest.mock("@/lib/auth-guard", () => ({
    __esModule: true,
    getAdminSession: jest.fn(),
}))

jest.mock("@/lib/complete-pending-order", () => ({
    __esModule: true,
    completePendingOrder: jest.fn(),
}))

import { getAdminSession } from "@/lib/auth-guard"

type RouteContext = { params: { orderId: string } }

function createJsonRequest(body: unknown): NextRequest {
    return { json: async () => body } as unknown as NextRequest
}

const PRODUCT_ID = "cmanualproduct000000000001"
const VARIANT_ID = "cmanualvariant000000000001"
const ORDER_ID = "cmanualorder0000000000001"

function makeManualOrder(
    status: "AWAITING_FULFILLMENT" | "PROCESSING" | "COMPLETED" | "PENDING" | "CLOSED",
    opts: { inventoryTracked?: boolean } = {},
) {
    const { inventoryTracked = true } = opts
    return {
        id: ORDER_ID,
        orderNo: "FAK-MANUAL-1",
        status,
        productId: PRODUCT_ID,
        variantId: VARIANT_ID,
        product: {
            id: PRODUCT_ID,
            productType: "MANUAL",
            name: "Manual Product",
            price: 100,
            inventoryTracked,
        },
        cards: [],
    }
}

function makeReturnedOrder(status: string) {
    return {
        id: ORDER_ID,
        orderNo: "FAK-MANUAL-1",
        email: "buyer@example.com",
        productId: PRODUCT_ID,
        variantId: VARIANT_ID,
        quantity: 1,
        amount: 100,
        status,
        paidAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
        product: { id: PRODUCT_ID, name: "Manual Product", price: 100 },
        cards: [],
    }
}

describe("PATCH /api/orders/[orderId] — paid MANUAL orders", () => {
    const adminSessionMock = getAdminSession as jest.Mock

    beforeEach(() => {
        adminSessionMock.mockReset()
        ;(prismaMock.$transaction as jest.Mock).mockReset()
        adminSessionMock.mockResolvedValue({ id: "admin_1", user: { id: "admin_1", email: "admin@test.com" } })
    })

    it.each(["AWAITING_FULFILLMENT", "PROCESSING"] as const)(
        "PATCH MANUAL %s -> CLOSED is rejected with 409 and points to the cancel flow",
        async (status) => {
            prismaMock.order.findUnique.mockResolvedValueOnce(makeManualOrder(status) as any)

            const res = await PATCH(
                createJsonRequest({ status: "CLOSED" }),
                { params: { orderId: ORDER_ID } } as any,
            )
            const data = await res.json()

            expect(res.status).toBe(409)
            expect(data.error).toMatch(/取消订单/)
            expect(prismaMock.$transaction).not.toHaveBeenCalled()
        },
    )

    it("PATCH -> REFUNDED is rejected (refunds go through the dedicated endpoints)", async () => {
        prismaMock.order.findUnique.mockResolvedValueOnce(makeManualOrder("AWAITING_FULFILLMENT") as any)

        const res = await PATCH(
            createJsonRequest({ status: "REFUNDED" }),
            { params: { orderId: ORDER_ID } } as any,
        )

        expect(res.status).toBe(409)
        expect(prismaMock.$transaction).not.toHaveBeenCalled()
    })

    it("PATCH COMPLETED -> CLOSED rejects with 409 (illegal transition)", async () => {
        prismaMock.order.findUnique.mockResolvedValueOnce(makeManualOrder("COMPLETED") as any)

        const res = await PATCH(
            createJsonRequest({ status: "CLOSED" }),
            { params: { orderId: ORDER_ID } } as any,
        )
        const data = await res.json()

        expect(res.status).toBe(409)
        expect(data.error).toBe("Invalid status transition")
        expect(prismaMock.$transaction).not.toHaveBeenCalled()
    })
})

describe("DELETE /api/orders/[orderId] — soft-close guards", () => {
    const adminSessionMock = getAdminSession as jest.Mock

    function makeTxFetch(
        status: "AWAITING_FULFILLMENT" | "PROCESSING" | "PENDING" | "CLOSED" | "REFUNDED",
        opts: { productType?: "MANUAL" | "NORMAL"; variantId?: string | null } = {},
    ) {
        const { productType = "MANUAL", variantId = VARIANT_ID } = opts
        return {
            id: ORDER_ID,
            orderNo: "FAK-MANUAL-1",
            status,
            productId: PRODUCT_ID,
            variantId,
            product: { productType, inventoryTracked: true },
            cards: [],
        }
    }

    function runTxCapturing(orderForFetch: unknown) {
        const txCalls: { table: string; args: unknown }[] = []
        ;(prismaMock.$transaction as jest.Mock).mockImplementation(async (fn: any) => {
            const tx = {
                order: {
                    findUnique: jest.fn(async () => orderForFetch),
                    update: jest.fn(async (args: unknown) => {
                        txCalls.push({ table: "order.update", args })
                        return {}
                    }),
                },
                card: {
                    updateMany: jest.fn(async (args: unknown) => {
                        txCalls.push({ table: "card.updateMany", args })
                        return { count: 0 }
                    }),
                },
                productVariant: {
                    update: jest.fn(async (args: unknown) => {
                        txCalls.push({ table: "productVariant.update", args })
                        return {}
                    }),
                },
            }
            return fn(tx)
        })
        return txCalls
    }

    beforeEach(() => {
        adminSessionMock.mockReset()
        ;(prismaMock.$transaction as jest.Mock).mockReset()
        ;(prismaMock.order.findUnique as jest.Mock).mockReset()
        adminSessionMock.mockResolvedValue({ id: "admin_1", user: { id: "admin_1", email: "admin@test.com" } })
    })

    it.each(["AWAITING_FULFILLMENT", "PROCESSING"] as const)(
        "DELETE MANUAL %s is rejected with 409 and writes nothing",
        async (status) => {
            const txCalls = runTxCapturing(makeTxFetch(status))

            const res = await DELETE({} as any as NextRequest, { params: { orderId: ORDER_ID } } as any)
            const data = await res.json()

            expect(res.status).toBe(409)
            expect(data.error).toMatch(/取消订单/)
            expect(txCalls).toEqual([])
        },
    )

    it("DELETE REFUNDED is rejected (REFUNDED is terminal, never overwritten to CLOSED)", async () => {
        const txCalls = runTxCapturing(makeTxFetch("REFUNDED"))

        const res = await DELETE({} as any as NextRequest, { params: { orderId: ORDER_ID } } as any)

        expect(res.status).toBe(409)
        expect(txCalls).toEqual([])
    })

    it("DELETE NORMAL PENDING still closes and unreserves cards, without touching variants", async () => {
        const txCalls = runTxCapturing(makeTxFetch("PENDING", { productType: "NORMAL", variantId: null }))
        ;(prismaMock.order.findUnique as jest.Mock).mockResolvedValueOnce(makeReturnedOrder("CLOSED") as any)

        const res = await DELETE({} as any as NextRequest, { params: { orderId: ORDER_ID } } as any)

        expect(res.status).toBe(200)
        expect(txCalls.find((c) => c.table === "order.update")).toBeDefined()
        expect(txCalls.find((c) => c.table === "card.updateMany")).toBeDefined()
        expect(txCalls.find((c) => c.table === "productVariant.update")).toBeUndefined()
    })
})
