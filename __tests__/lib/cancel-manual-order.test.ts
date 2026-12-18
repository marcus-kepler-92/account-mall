/**
 * lib/cancel-manual-order.ts — admin cancel of paid-but-unfulfilled MANUAL orders.
 */
import { prismaMock } from "../../__mocks__/prisma"

jest.mock("@/lib/prisma", () => {
    const { prismaMock } = require("../../__mocks__/prisma")
    return { __esModule: true, prisma: prismaMock }
})

jest.mock("@/lib/zpay", () => ({
    __esModule: true,
    isZpayConfigured: jest.fn(),
    refundZpayOrder: jest.fn(),
}))

jest.mock("@/lib/domains/distributors", () => ({
    __esModule: true,
    cancelOrderCommissions: jest.fn().mockResolvedValue({ count: 0 }),
}))

import { cancelManualOrder } from "@/lib/cancel-manual-order"
import { isZpayConfigured, refundZpayOrder } from "@/lib/zpay"
import { cancelOrderCommissions } from "@/lib/domains/distributors"
import type { CancelManualOrderInput } from "@/lib/validations/order"

const ORDER_ID = "cmanualorder0000000000001"
const VARIANT_ID = "cmanualvariant000000000001"
const ADMIN_ID = "admin_1"

const zpayConfigured = isZpayConfigured as jest.Mock
const zpayRefund = refundZpayOrder as jest.Mock

function makeOrder(overrides: Record<string, unknown> = {}, product: Record<string, unknown> = {}) {
    return {
        id: ORDER_ID,
        orderNo: "FAK-MANUAL-1",
        status: "AWAITING_FULFILLMENT",
        amount: 99,
        variantId: VARIANT_ID,
        product: { productType: "MANUAL", inventoryTracked: true, ...product },
        cancellation: null,
        ...overrides,
    }
}

function input(overrides: Partial<CancelManualOrderInput> = {}): CancelManualOrderInput {
    return {
        reason: "BUYER_REQUEST",
        buyerNote: "",
        internalNote: "",
        restock: true,
        notifyBuyer: true,
        ...overrides,
    }
}

function setupTx(updateCount = 1) {
    ;(prismaMock.$transaction as unknown as jest.Mock).mockImplementation(async (cb: (tx: typeof prismaMock) => unknown) =>
        cb(prismaMock),
    )
    ;(prismaMock.order.updateMany as jest.Mock).mockResolvedValue({ count: updateCount })
    ;(prismaMock.orderCancellation.create as jest.Mock).mockResolvedValue({ id: "oc_1" })
    ;(prismaMock.productVariant.update as jest.Mock).mockResolvedValue({})
}

function run(i: CancelManualOrderInput = input()) {
    return cancelManualOrder({ orderId: ORDER_ID, operatorId: ADMIN_ID, input: i })
}

beforeEach(() => {
    zpayConfigured.mockReset().mockReturnValue(true)
    zpayRefund.mockReset()
    jest.spyOn(console, "warn").mockImplementation(() => {})
    jest.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(() => {
    jest.restoreAllMocks()
})

describe("cancelManualOrder — guards", () => {
    it("NOT_FOUND when the order does not exist", async () => {
        prismaMock.order.findUnique.mockResolvedValueOnce(null)
        expect(await run()).toMatchObject({ ok: false, code: "NOT_FOUND" })
    })

    it("is idempotent: already cancelled → ok, no provider call, no writes", async () => {
        prismaMock.order.findUnique.mockResolvedValueOnce(
            makeOrder({ status: "REFUNDED", cancellation: { id: "oc_1" } }) as any,
        )
        const res = await run(input())
        expect(res).toEqual({ ok: true, status: "REFUNDED", alreadyCancelled: true })
        expect(zpayRefund).not.toHaveBeenCalled()
        expect(prismaMock.$transaction).not.toHaveBeenCalled()
    })

    it("NOT_MANUAL for NORMAL / AUTO_FETCH orders", async () => {
        prismaMock.order.findUnique.mockResolvedValueOnce(makeOrder({}, { productType: "NORMAL" }) as any)
        expect(await run()).toMatchObject({ ok: false, code: "NOT_MANUAL" })
    })

    it.each(["PENDING", "COMPLETED", "CLOSED", "REFUNDED"])("INVALID_STATE from %s", async (status) => {
        prismaMock.order.findUnique.mockResolvedValueOnce(makeOrder({ status }) as any)
        expect(await run()).toMatchObject({ ok: false, code: "INVALID_STATE" })
        expect(prismaMock.$transaction).not.toHaveBeenCalled()
    })

})

describe("cancelManualOrder — paid orders always refund online", () => {
    it("ONLINE_REFUND_UNAVAILABLE when z-pay is not configured — a paid order cannot be cancelled", async () => {
        zpayConfigured.mockReturnValue(false)
        prismaMock.order.findUnique.mockResolvedValueOnce(makeOrder() as any)
        expect(await run(input())).toMatchObject({
            ok: false,
            code: "ONLINE_REFUND_UNAVAILABLE",
        })
        expect(zpayRefund).not.toHaveBeenCalled()
        expect(prismaMock.$transaction).not.toHaveBeenCalled()
    })

    it("provider error → PROVIDER_UNAVAILABLE, order untouched", async () => {
        prismaMock.order.findUnique.mockResolvedValueOnce(makeOrder() as any)
        zpayRefund.mockResolvedValueOnce(null)
        expect(await run(input())).toMatchObject({ ok: false, code: "PROVIDER_UNAVAILABLE" })
        expect(prismaMock.$transaction).not.toHaveBeenCalled()
    })

    it("provider decline → PROVIDER_REJECTED with provider message, order untouched", async () => {
        prismaMock.order.findUnique.mockResolvedValueOnce(makeOrder() as any)
        zpayRefund.mockResolvedValueOnce({ ok: false, message: "余额不足" })
        const res = await run(input())
        expect(res).toMatchObject({ ok: false, code: "PROVIDER_REJECTED" })
        expect(!res.ok && res.message).toContain("余额不足")
        expect(prismaMock.$transaction).not.toHaveBeenCalled()
    })

    it("success: refunds full amount, flips to REFUNDED with guard, writes cancellation, restocks", async () => {
        prismaMock.order.findUnique.mockResolvedValueOnce(makeOrder({ status: "PROCESSING" }) as any)
        zpayRefund.mockResolvedValueOnce({ ok: true })
        setupTx()

        const res = await run(
            input({
                reason: "PRICE_ERROR",
                buyerNote: "价格标错了，抱歉",
                internalNote: "已和买家沟通",
            }),
        )

        expect(res).toEqual({ ok: true, status: "REFUNDED" })
        expect(zpayRefund).toHaveBeenCalledWith("FAK-MANUAL-1", "99.00")
        expect(prismaMock.order.updateMany).toHaveBeenCalledWith({
            where: { id: ORDER_ID, status: { in: ["AWAITING_FULFILLMENT", "PROCESSING"] } },
            data: { status: "REFUNDED", refundedAt: expect.any(Date) },
        })
        expect(prismaMock.orderCancellation.create).toHaveBeenCalledWith({
            data: expect.objectContaining({
                orderId: ORDER_ID,
                reason: "PRICE_ERROR",
                buyerNote: "价格标错了，抱歉",
                internalNote: "已和买家沟通",
                refundMethod: "ONLINE",
                refundAmount: 99,
                restocked: true,
                notifyBuyer: true,
                fromStatus: "PROCESSING",
                cancelledBy: ADMIN_ID,
            }),
        })
        expect(prismaMock.productVariant.update).toHaveBeenCalledWith({
            where: { id: VARIANT_ID },
            data: { stockQuantity: { increment: 1 } },
        })
        expect(cancelOrderCommissions).toHaveBeenCalledWith(ORDER_ID, prismaMock)
    })

    it("provider refunded but order changed concurrently → REFUNDED_BUT_DB_FAILED naming the order", async () => {
        prismaMock.order.findUnique.mockResolvedValueOnce(makeOrder() as any)
        zpayRefund.mockResolvedValueOnce({ ok: true })
        setupTx(0)

        const res = await run(input())

        expect(res).toMatchObject({ ok: false, code: "REFUNDED_BUT_DB_FAILED" })
        expect(!res.ok && res.message).toContain("FAK-MANUAL-1")
        expect(prismaMock.orderCancellation.create).not.toHaveBeenCalled()
    })
})

describe("cancelManualOrder — restock, notes, free orders", () => {
    beforeEach(() => {
        zpayRefund.mockResolvedValue({ ok: true })
    })

    it("stores empty notes as null", async () => {
        prismaMock.order.findUnique.mockResolvedValueOnce(makeOrder() as any)
        setupTx()

        await run(input())

        expect(prismaMock.orderCancellation.create).toHaveBeenCalledWith({
            data: expect.objectContaining({ refundMethod: "ONLINE", buyerNote: null, internalNote: null }),
        })
    })

    it("does not restock when the admin unticks restock", async () => {
        prismaMock.order.findUnique.mockResolvedValueOnce(makeOrder() as any)
        setupTx()

        await run(input({ restock: false, reason: "OUT_OF_STOCK" }))

        expect(prismaMock.productVariant.update).not.toHaveBeenCalled()
        expect(prismaMock.orderCancellation.create).toHaveBeenCalledWith({
            data: expect.objectContaining({ restocked: false }),
        })
    })

    it("never restocks an untracked product, even if requested", async () => {
        prismaMock.order.findUnique.mockResolvedValueOnce(makeOrder({}, { inventoryTracked: false }) as any)
        setupTx()

        await run(input({ restock: true }))

        expect(prismaMock.productVariant.update).not.toHaveBeenCalled()
        expect(prismaMock.orderCancellation.create).toHaveBeenCalledWith({
            data: expect.objectContaining({ restocked: false }),
        })
    })

    it("zero-amount order + concurrent change → CONCURRENT_CHANGE (nothing refunded, safe to retry)", async () => {
        prismaMock.order.findUnique.mockResolvedValueOnce(makeOrder({ amount: 0 }) as any)
        setupTx(0)

        expect(await run()).toMatchObject({ ok: false, code: "CONCURRENT_CHANGE" })
        expect(zpayRefund).not.toHaveBeenCalled()
    })

    it("zero-amount order → CLOSED with refundMethod NONE, no provider call, no refundedAt", async () => {
        prismaMock.order.findUnique.mockResolvedValueOnce(makeOrder({ amount: 0 }) as any)
        setupTx()

        const res = await run(input())

        expect(res).toEqual({ ok: true, status: "CLOSED" })
        expect(zpayRefund).not.toHaveBeenCalled()
        expect(prismaMock.order.updateMany).toHaveBeenCalledWith({
            where: { id: ORDER_ID, status: { in: ["AWAITING_FULFILLMENT", "PROCESSING"] } },
            data: { status: "CLOSED" },
        })
        expect(prismaMock.orderCancellation.create).toHaveBeenCalledWith({
            data: expect.objectContaining({ refundMethod: "NONE", refundAmount: 0 }),
        })
    })
})
