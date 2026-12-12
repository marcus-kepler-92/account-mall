/**
 * GET /api/payment/zpay/notify with REAL MD5 signatures (verify is not mocked).
 *
 * z-pay delivers its async notify as a GET with params in the query string.
 * Production 405'd every one of these while only POST was exported, so paid
 * orders stayed PENDING. These tests pin the business rules end to end:
 * the query string must verify against the merchant key exactly as z-pay
 * signs it, tampered params must be rejected before any DB write, and a
 * notify racing the pay-return page must complete the order exactly once.
 */
import { createHash } from "crypto"
import { NextRequest } from "next/server"
import { GET } from "@/app/api/payment/zpay/notify/route"

jest.mock("@/lib/config", () => ({
    config: {
        siteUrl: "https://example.com",
        zpayPid: "1001",
        zpayKey: "test_key",
        zpaySubmitUrl: "https://z-pay.cn/submit.php",
        zpaySiteName: "Test Site",
    },
}))

jest.mock("@/lib/prisma", () => {
    const { prismaMock } = require("../../__mocks__/prisma")
    return { __esModule: true, prisma: prismaMock }
})

jest.mock("@/lib/order-completion-email", () => ({
    sendOrderCompletionEmail: jest.fn().mockResolvedValue(undefined),
}))

jest.mock("@/lib/calculate-order-commission", () => ({
    createOrderCommissions: jest.fn().mockResolvedValue(undefined),
}))

jest.mock("@/lib/domains/distributors", () => ({
    checkAndIssueMilestoneBonuses: jest.fn().mockResolvedValue(undefined),
}))

import { prismaMock } from "../../__mocks__/prisma"
import { sendOrderCompletionEmail } from "@/lib/order-completion-email"
import { createOrderCommissions } from "@/lib/calculate-order-commission"

const emailMock = sendOrderCompletionEmail as jest.Mock
const commissionMock = createOrderCommissions as jest.Mock

/** Sign exactly like z-pay: drop sign/sign_type/empty, sort keys, md5(prestr + key). */
function zpaySign(params: Record<string, string>, key = "test_key"): string {
    const prestr = Object.keys(params)
        .filter((k) => k !== "sign" && k !== "sign_type" && params[k].trim() !== "")
        .sort()
        .map((k) => `${k}=${params[k].trim()}`)
        .join("&")
    return createHash("md5").update(prestr + key, "utf8").digest("hex")
}

function signedNotifyParams(overrides: Record<string, string> = {}): Record<string, string> {
    const params: Record<string, string> = {
        pid: "1001",
        trade_no: "2026121323001465",
        out_trade_no: "bac5d307-9fe8-4dab-9e44-af7fdfb9f89b",
        type: "alipay",
        name: "美区Apple ID独享账号 + 美国苹果商城号",
        money: "42.00",
        trade_status: "TRADE_SUCCESS",
        param: "",
        ...overrides,
    }
    return { ...params, sign: zpaySign(params), sign_type: "MD5" }
}

function getRequest(params: Record<string, string>): NextRequest {
    return new NextRequest(
        `https://voidlogins.com/api/payment/zpay/notify?${new URLSearchParams(params).toString()}`,
        { method: "GET" },
    )
}

function pendingOrder(overrides: Record<string, unknown> = {}) {
    return {
        id: "ord_1",
        orderNo: "bac5d307-9fe8-4dab-9e44-af7fdfb9f89b",
        status: "PENDING",
        amount: 42,
        email: "buyer@example.com",
        quantity: 1,
        distributorId: null,
        discountPercentApplied: null,
        exitDiscountMeta: null,
        expiresAt: null,
        product: { name: "美区Apple ID独享账号", productType: "NORMAL", commissionMode: "GLOBAL", commissionValue: null },
        cards: [{ id: "c1", status: "RESERVED", unitCost: null }],
        ...overrides,
    } as any
}

describe("GET /api/payment/zpay/notify — real signature", () => {
    beforeEach(() => {
        jest.clearAllMocks()
        prismaMock.order.findFirst.mockReset()
        prismaMock.order.updateMany.mockReset()
        prismaMock.card.updateMany.mockReset()
        prismaMock.$transaction.mockReset()
        prismaMock.$transaction.mockImplementation(async (fn: any) => fn(prismaMock))
    })

    it("verifies a z-pay signed query string (Chinese name, '+', empty param) and completes the order", async () => {
        prismaMock.order.findFirst.mockResolvedValue(pendingOrder())
        prismaMock.order.updateMany.mockResolvedValue({ count: 1 })

        const res = await GET(getRequest(signedNotifyParams()))

        expect(res.status).toBe(200)
        expect(await res.text()).toBe("success")
        expect(prismaMock.order.updateMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: "ord_1", status: "PENDING" },
                data: expect.objectContaining({ status: "COMPLETED", paidAt: expect.any(Date) }),
            }),
        )
        expect(prismaMock.card.updateMany).toHaveBeenCalledWith({
            where: { orderId: "ord_1", status: "RESERVED" },
            data: { status: "SOLD" },
        })
        expect(emailMock).toHaveBeenCalledTimes(1)
    })

    it("rejects a tampered amount before touching the database", async () => {
        const params = signedNotifyParams()
        params.money = "0.01" // signature was computed for 42.00

        const res = await GET(getRequest(params))

        expect(res.status).toBe(400)
        expect(await res.text()).toBe("failure")
        expect(prismaMock.order.findFirst).not.toHaveBeenCalled()
        expect(prismaMock.order.updateMany).not.toHaveBeenCalled()
    })

    it("rejects a signature made with the wrong merchant key", async () => {
        const params = signedNotifyParams()
        const { sign: _sign, sign_type: _type, ...unsigned } = params
        params.sign = zpaySign(unsigned, "attacker_key")

        const res = await GET(getRequest(params))

        expect(res.status).toBe(400)
        expect(prismaMock.order.findFirst).not.toHaveBeenCalled()
    })

    it("rejects a correctly signed notify whose amount differs from the order", async () => {
        prismaMock.order.findFirst.mockResolvedValue(pendingOrder({ amount: 62 }))

        const res = await GET(getRequest(signedNotifyParams({ money: "42.00" })))

        expect(res.status).toBe(400)
        expect(prismaMock.order.updateMany).not.toHaveBeenCalled()
    })

    it("acks a non-success trade_status without completing (so z-pay stops retrying)", async () => {
        prismaMock.order.findFirst.mockResolvedValue(pendingOrder())

        const res = await GET(getRequest(signedNotifyParams({ trade_status: "WAIT_BUYER_PAY" })))

        expect(res.status).toBe(200)
        expect(await res.text()).toBe("success")
        expect(prismaMock.order.updateMany).not.toHaveBeenCalled()
    })

    it("creates the distributor commission exactly once when notify races the pay-return page", async () => {
        // Both callers read the order while it is still PENDING (stale read),
        // but only the first status-guarded update wins.
        prismaMock.order.findFirst.mockResolvedValue(pendingOrder({ distributorId: "dist_1" }))
        prismaMock.order.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 })

        const params = signedNotifyParams()
        const [first, second] = await Promise.all([GET(getRequest(params)), GET(getRequest(params))])

        expect(first.status).toBe(200)
        expect(second.status).toBe(200)
        expect(prismaMock.card.updateMany).toHaveBeenCalledTimes(1)
        expect(commissionMock).toHaveBeenCalledTimes(1)
        expect(commissionMock.mock.calls[0][1]).toEqual(
            expect.objectContaining({ orderId: "ord_1", distributorId: "dist_1", orderAmount: 42 }),
        )
        expect(emailMock).toHaveBeenCalledTimes(1)
    })

    it("acks a replayed notify for an already COMPLETED order without re-completing", async () => {
        prismaMock.order.findFirst.mockResolvedValue(pendingOrder({ status: "COMPLETED" }))

        const res = await GET(getRequest(signedNotifyParams()))

        expect(res.status).toBe(200)
        expect(await res.text()).toBe("success")
        expect(prismaMock.$transaction).not.toHaveBeenCalled()
        expect(emailMock).not.toHaveBeenCalled()
    })

    it("returns 500 (so z-pay retries) when the completion transaction fails", async () => {
        prismaMock.order.findFirst.mockResolvedValue(pendingOrder())
        prismaMock.$transaction.mockRejectedValueOnce(new Error("DB_ERROR"))

        const res = await GET(getRequest(signedNotifyParams()))

        expect(res.status).toBe(500)
        expect(await res.text()).toBe("failure")
    })
})
