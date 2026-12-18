/**
 * POST /api/admin/orders/[orderId]/cancel — route layer (auth, validation,
 * error mapping, buyer email). Business rules live in lib/cancel-manual-order
 * and are covered by __tests__/lib/cancel-manual-order.test.ts.
 */
import { type NextRequest } from "next/server"

jest.mock("@/lib/auth-guard", () => ({
    __esModule: true,
    getAdminSession: jest.fn(),
}))

jest.mock("@/lib/cancel-manual-order", () => ({
    __esModule: true,
    cancelManualOrder: jest.fn(),
}))

jest.mock("@/lib/order-cancelled-email", () => ({
    __esModule: true,
    sendOrderCancelledEmail: jest.fn().mockResolvedValue(undefined),
}))

import { POST } from "@/app/api/admin/orders/[orderId]/cancel/route"
import { getAdminSession } from "@/lib/auth-guard"
import { cancelManualOrder } from "@/lib/cancel-manual-order"
import { sendOrderCancelledEmail } from "@/lib/order-cancelled-email"

const ORDER_ID = "cmanualorder0000000000001"
const sessionMock = getAdminSession as jest.Mock
const cancelMock = cancelManualOrder as jest.Mock
const emailMock = sendOrderCancelledEmail as jest.Mock

const validBody = {
    reason: "OUT_OF_STOCK",
    buyerNote: "  暂时缺货  ",
    internalNote: "",
    restock: false,
    notifyBuyer: true,
}

function req(body: unknown, invalidJson = false): NextRequest {
    return {
        json: invalidJson ? jest.fn().mockRejectedValue(new Error("bad")) : jest.fn().mockResolvedValue(body),
    } as unknown as NextRequest
}
const ctx = () => ({ params: Promise.resolve({ orderId: ORDER_ID }) })

beforeEach(() => {
    sessionMock.mockReset().mockResolvedValue({ user: { id: "admin_1", email: "admin@test.com" } })
    cancelMock.mockReset()
    emailMock.mockClear()
})

it("401 without an admin session", async () => {
    sessionMock.mockResolvedValue(null)
    const res = await POST(req(validBody), ctx())
    expect(res.status).toBe(401)
    expect(cancelMock).not.toHaveBeenCalled()
})

it("400 on invalid JSON", async () => {
    const res = await POST(req(null, true), ctx())
    expect(res.status).toBe(400)
})

it("400 VALIDATION_FAILED when reason=OTHER has no internal note", async () => {
    const res = await POST(req({ ...validBody, reason: "OTHER", internalNote: "   " }), ctx())
    const body = await res.json()
    expect(res.status).toBe(400)
    expect(body.code).toBe("VALIDATION_FAILED")
    expect(body.details.internalNote).toBeDefined()
    expect(cancelMock).not.toHaveBeenCalled()
})

it("ignores a client-supplied refundMethod (paid orders are always refunded online)", async () => {
    cancelMock.mockResolvedValueOnce({ ok: true, status: "REFUNDED" })

    await POST(req({ ...validBody, refundMethod: "OFFLINE" }), ctx())

    expect(cancelMock.mock.calls[0][0].input).not.toHaveProperty("refundMethod")
})

it("400 VALIDATION_FAILED when buyer note exceeds 500 chars", async () => {
    const res = await POST(req({ ...validBody, buyerNote: "x".repeat(501) }), ctx())
    expect(res.status).toBe(400)
    expect(cancelMock).not.toHaveBeenCalled()
})

it("200: passes trimmed input + operator to the service and emails the buyer", async () => {
    cancelMock.mockResolvedValueOnce({ ok: true, status: "REFUNDED" })

    const res = await POST(req(validBody), ctx())

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, status: "REFUNDED" })
    expect(cancelMock).toHaveBeenCalledWith({
        orderId: ORDER_ID,
        operatorId: "admin_1",
        input: { ...validBody, buyerNote: "暂时缺货" },
    })
    expect(emailMock).toHaveBeenCalledWith(ORDER_ID)
})

it("200 on an idempotent retry, without re-sending the email", async () => {
    cancelMock.mockResolvedValueOnce({ ok: true, status: "REFUNDED", alreadyCancelled: true })

    const res = await POST(req(validBody), ctx())

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, status: "REFUNDED", alreadyCancelled: true })
    expect(emailMock).not.toHaveBeenCalled()
})

it.each([
    ["NOT_FOUND", 404],
    ["NOT_MANUAL", 409],
    ["INVALID_STATE", 409],
    ["CONCURRENT_CHANGE", 409],
    ["ONLINE_REFUND_UNAVAILABLE", 409],
    ["PROVIDER_REJECTED", 400],
    ["PROVIDER_UNAVAILABLE", 503],
    ["REFUNDED_BUT_DB_FAILED", 500],
])("maps %s to HTTP %i and sends no email", async (code, status) => {
    cancelMock.mockResolvedValueOnce({ ok: false, code, message: `msg-${code}` })

    const res = await POST(req(validBody), ctx())
    const body = await res.json()

    expect(res.status).toBe(status)
    expect(body.error).toBe(`msg-${code}`)
    expect(emailMock).not.toHaveBeenCalled()
})
