import { GET, POST } from "@/app/api/payment/zpay/notify/route"
import { NextRequest } from "next/server"

jest.mock("@/lib/prisma", () => {
    const { prismaMock } = require("../../__mocks__/prisma")
    return { __esModule: true, prisma: prismaMock }
})

jest.mock("@/lib/zpay", () => ({
    verifyZpayNotifySign: jest.fn(),
}))

jest.mock("@/lib/order-completion-email", () => ({
    sendOrderCompletionEmail: jest.fn().mockResolvedValue(undefined),
}))

import { verifyZpayNotifySign } from "@/lib/zpay"
import { prismaMock } from "../../__mocks__/prisma"

const verifyMock = verifyZpayNotifySign as jest.Mock

function createNotifyRequest(params: Record<string, string>): Request {
    const formData = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) {
        formData.append(k, v)
    }
    return new Request("http://localhost/api/payment/zpay/notify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: formData.toString(),
    }) as unknown as Request
}

describe("POST /api/payment/zpay/notify", () => {
    beforeEach(() => {
        verifyMock.mockReset()
        prismaMock.order.findFirst.mockReset()
        prismaMock.$transaction.mockReset()
    })

    it("returns failure when body is not form", async () => {
        const req = new Request("http://localhost/api/payment/zpay/notify", {
            method: "POST",
            body: "not form",
        }) as unknown as Request
        const res = await POST(req as any)
        expect(res.status).toBe(400)
        expect(await res.text()).toBe("failure")
    })

    it("parses application/x-www-form-urlencoded body and completes order", async () => {
        verifyMock.mockReturnValue(true)
        prismaMock.order.findFirst.mockResolvedValue({
            id: "ord_1",
            orderNo: "order-1",
            status: "PENDING",
            amount: 1,
            product: { name: "Test" },
            cards: [{ id: "c1", status: "RESERVED" }],
        } as any)
        prismaMock.order.updateMany.mockResolvedValue({ count: 1 })
        ;(prismaMock.$transaction as jest.Mock).mockImplementation(async (fn: (tx: typeof prismaMock) => Promise<number>) => {
            return await fn(prismaMock)
        })
        const body = new URLSearchParams({
            out_trade_no: "order-1",
            money: "1.00",
            trade_status: "TRADE_SUCCESS",
        }).toString()
        const req = new Request("http://localhost/api/payment/zpay/notify", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body,
        }) as unknown as Request
        const res = await POST(req as any)
        expect(res.status).toBe(200)
        expect(await res.text()).toBe("success")
        expect(prismaMock.order.updateMany).toHaveBeenCalled()
    })

    it("returns failure when sign verification fails", async () => {
        verifyMock.mockReturnValue(false)
        const req = createNotifyRequest({
            out_trade_no: "order-1",
            money: "99.00",
            trade_status: "TRADE_SUCCESS",
        })
        const res = await POST(req as any)
        expect(res.status).toBe(400)
        expect(await res.text()).toBe("failure")
    })

    it("returns failure when out_trade_no or amount missing", async () => {
        verifyMock.mockReturnValue(true)
        const req = createNotifyRequest({
            trade_status: "TRADE_SUCCESS",
        })
        const res = await POST(req as any)
        expect(res.status).toBe(400)
        expect(await res.text()).toBe("failure")
        expect(prismaMock.order.findFirst).not.toHaveBeenCalled()
    })

    it("returns failure when order not found", async () => {
        verifyMock.mockReturnValue(true)
        prismaMock.order.findFirst.mockResolvedValue(null)
        const req = createNotifyRequest({
            out_trade_no: "unknown-order",
            money: "99.00",
            trade_status: "TRADE_SUCCESS",
        })
        const res = await POST(req as any)
        expect(res.status).toBe(400)
        expect(await res.text()).toBe("failure")
    })

    it("returns failure when amount mismatch", async () => {
        verifyMock.mockReturnValue(true)
        prismaMock.order.findFirst.mockResolvedValue({
            id: "ord_1",
            orderNo: "order-1",
            status: "PENDING",
            amount: 100,
            product: { name: "Test" },
            cards: [{ id: "c1", status: "RESERVED" }],
        } as any)
        const req = createNotifyRequest({
            out_trade_no: "order-1",
            money: "99.00",
            trade_status: "TRADE_SUCCESS",
        })
        const res = await POST(req as any)
        expect(res.status).toBe(400)
        expect(await res.text()).toBe("failure")
        expect(prismaMock.$transaction).not.toHaveBeenCalled()
    })

    it("returns success and completes order when valid notify (money field)", async () => {
        verifyMock.mockReturnValue(true)
        prismaMock.order.findFirst.mockResolvedValue({
            id: "ord_1",
            orderNo: "order-1",
            status: "PENDING",
            amount: 99,
            product: { name: "Test" },
            cards: [{ id: "c1", status: "RESERVED" }],
        } as any)
        prismaMock.order.updateMany.mockResolvedValue({ count: 1 })
        ;(prismaMock.$transaction as jest.Mock).mockImplementation(async (fn: (tx: typeof prismaMock) => Promise<number>) => {
            return await fn(prismaMock)
        })
        const req = createNotifyRequest({
            out_trade_no: "order-1",
            money: "99.00",
            trade_status: "TRADE_SUCCESS",
        })
        const res = await POST(req as any)
        expect(res.status).toBe(200)
        expect(await res.text()).toBe("success")
        expect(prismaMock.order.updateMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: "ord_1", status: "PENDING" },
                data: expect.objectContaining({ status: "COMPLETED", paidAt: expect.any(Date) }),
            }),
        )
        expect(prismaMock.card.updateMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { orderId: "ord_1", status: "RESERVED" },
                data: { status: "SOLD" },
            }),
        )
    })

    it("accepts amount with single decimal (0.1 normalizes to 0.10)", async () => {
        verifyMock.mockReturnValue(true)
        prismaMock.order.findFirst.mockResolvedValue({
            id: "ord_1",
            orderNo: "order-1",
            status: "PENDING",
            amount: 0.1,
            product: { name: "Test" },
            cards: [{ id: "c1", status: "RESERVED" }],
        } as any)
        prismaMock.order.updateMany.mockResolvedValue({ count: 1 })
        ;(prismaMock.$transaction as jest.Mock).mockImplementation(async (fn: (tx: typeof prismaMock) => Promise<number>) => {
            return await fn(prismaMock)
        })
        const req = createNotifyRequest({
            out_trade_no: "order-1",
            money: "0.1",
            trade_status: "TRADE_SUCCESS",
        })
        const res = await POST(req as any)
        expect(res.status).toBe(200)
        expect(await res.text()).toBe("success")
        expect(prismaMock.order.updateMany).toHaveBeenCalled()
    })

    it("accepts total_fee as amount field", async () => {
        verifyMock.mockReturnValue(true)
        prismaMock.order.findFirst.mockResolvedValue({
            id: "ord_1",
            orderNo: "order-1",
            status: "PENDING",
            amount: 50.5,
            product: { name: "Test" },
            cards: [{ id: "c1", status: "RESERVED" }],
        } as any)
        prismaMock.order.updateMany.mockResolvedValue({ count: 1 })
        ;(prismaMock.$transaction as jest.Mock).mockImplementation(async (fn: (tx: typeof prismaMock) => Promise<number>) => {
            return await fn(prismaMock)
        })
        const req = createNotifyRequest({
            out_trade_no: "order-1",
            total_fee: "50.50",
            trade_status: "TRADE_SUCCESS",
        })
        const res = await POST(req as any)
        expect(res.status).toBe(200)
        expect(await res.text()).toBe("success")
    })

    it("returns success without updating when order already COMPLETED", async () => {
        verifyMock.mockReturnValue(true)
        prismaMock.order.findFirst.mockResolvedValue({
            id: "ord_1",
            orderNo: "order-1",
            status: "COMPLETED",
            amount: 99,
        } as any)
        const req = createNotifyRequest({
            out_trade_no: "order-1",
            money: "99.00",
            trade_status: "TRADE_SUCCESS",
        })
        const res = await POST(req as any)
        expect(res.status).toBe(200)
        expect(await res.text()).toBe("success")
        expect(prismaMock.$transaction).not.toHaveBeenCalled()
    })

    it("returns success without updating when order is CLOSED (race with cron)", async () => {
        verifyMock.mockReturnValue(true)
        prismaMock.order.findFirst.mockResolvedValue({
            id: "ord_1",
            orderNo: "order-1",
            status: "CLOSED",
            amount: 99,
            product: { name: "Test" },
            cards: [],
        } as any)
        const req = createNotifyRequest({
            out_trade_no: "order-1",
            money: "99.00",
            trade_status: "TRADE_SUCCESS",
        })
        const res = await POST(req as any)
        expect(res.status).toBe(200)
        expect(await res.text()).toBe("success")
        expect(prismaMock.$transaction).not.toHaveBeenCalled()
    })

    it("returns success for status=success (alternative success value)", async () => {
        verifyMock.mockReturnValue(true)
        prismaMock.order.findFirst.mockResolvedValue({
            id: "ord_1",
            orderNo: "order-1",
            status: "PENDING",
            amount: 99,
            product: { name: "Test" },
            cards: [{ id: "c1", status: "RESERVED" }],
        } as any)
        prismaMock.order.updateMany.mockResolvedValue({ count: 1 })
        ;(prismaMock.$transaction as jest.Mock).mockImplementation(async (fn: (tx: typeof prismaMock) => Promise<number>) => {
            return await fn(prismaMock)
        })
        const req = createNotifyRequest({
            out_trade_no: "order-1",
            money: "99.00",
            status: "success",
        })
        const res = await POST(req as any)
        expect(res.status).toBe(200)
        expect(await res.text()).toBe("success")
    })

    it("returns success without completing order when trade_status is missing (only TRADE_SUCCESS is success)", async () => {
        verifyMock.mockReturnValue(true)
        const req = createNotifyRequest({
            out_trade_no: "order-1",
            money: "0.50",
        })
        const res = await POST(req as any)
        expect(res.status).toBe(200)
        expect(await res.text()).toBe("success")
    })

    it("returns 500 when transaction throws", async () => {
        verifyMock.mockReturnValue(true)
        prismaMock.order.findFirst.mockResolvedValue({
            id: "ord_1",
            orderNo: "order-1",
            status: "PENDING",
            amount: 99,
            product: { name: "Test" },
            cards: [{ id: "c1", status: "RESERVED" }],
        } as any)
        prismaMock.$transaction.mockRejectedValueOnce(new Error("DB_ERROR"))
        const req = createNotifyRequest({
            out_trade_no: "order-1",
            money: "99.00",
            trade_status: "TRADE_SUCCESS",
        })
        const res = await POST(req as any)
        expect(res.status).toBe(500)
        expect(await res.text()).toBe("failure")
    })
})

describe("GET /api/payment/zpay/notify (z-pay delivers async notify as GET)", () => {
    beforeEach(() => {
        verifyMock.mockReset()
        prismaMock.order.findFirst.mockReset()
        prismaMock.order.updateMany.mockReset()
        prismaMock.card.updateMany.mockReset()
        prismaMock.$transaction.mockReset()
    })

    function createGetRequest(params: Record<string, string>): NextRequest {
        const qs = new URLSearchParams(params).toString()
        return new NextRequest(`http://localhost/api/payment/zpay/notify?${qs}`, { method: "GET" })
    }

    it("completes a PENDING order from query-string params", async () => {
        verifyMock.mockReturnValue(true)
        prismaMock.order.findFirst.mockResolvedValue({
            id: "ord_1",
            orderNo: "order-1",
            status: "PENDING",
            amount: 42,
            product: { name: "Test" },
            cards: [{ id: "c1", status: "RESERVED" }],
        } as any)
        prismaMock.order.updateMany.mockResolvedValue({ count: 1 })
        ;(prismaMock.$transaction as jest.Mock).mockImplementation(async (fn: (tx: typeof prismaMock) => Promise<number>) => {
            return await fn(prismaMock)
        })
        const res = await GET(
            createGetRequest({
                pid: "1001",
                trade_no: "2026121323001465",
                out_trade_no: "order-1",
                type: "alipay",
                name: "Test",
                money: "42.00",
                trade_status: "TRADE_SUCCESS",
                sign: "abc",
                sign_type: "MD5",
            }),
        )
        expect(res.status).toBe(200)
        expect(await res.text()).toBe("success")
        expect(verifyMock).toHaveBeenCalledWith(expect.objectContaining({ out_trade_no: "order-1", sign: "abc" }))
        expect(prismaMock.order.updateMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: "ord_1", status: "PENDING" },
                data: expect.objectContaining({ status: "COMPLETED" }),
            }),
        )
    })

    it("returns failure when sign verification fails", async () => {
        verifyMock.mockReturnValue(false)
        const res = await GET(
            createGetRequest({ out_trade_no: "order-1", money: "42.00", trade_status: "TRADE_SUCCESS", sign: "bad" }),
        )
        expect(res.status).toBe(400)
        expect(await res.text()).toBe("failure")
        expect(prismaMock.order.findFirst).not.toHaveBeenCalled()
    })

    it("returns success without updating when order already COMPLETED", async () => {
        verifyMock.mockReturnValue(true)
        prismaMock.order.findFirst.mockResolvedValue({
            id: "ord_1",
            orderNo: "order-1",
            status: "COMPLETED",
            amount: 42,
        } as any)
        const res = await GET(
            createGetRequest({ out_trade_no: "order-1", money: "42.00", trade_status: "TRADE_SUCCESS", sign: "abc" }),
        )
        expect(res.status).toBe(200)
        expect(await res.text()).toBe("success")
        expect(prismaMock.$transaction).not.toHaveBeenCalled()
    })
})
