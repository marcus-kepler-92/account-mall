import type { NextRequest } from "next/server"
import { checkOrderCreateRateLimit } from "@/lib/rate-limit"

jest.mock("@/lib/config", () => ({
    config: {
        nodeEnv: "production",
        orderRateLimitPoints: 10,
        orderFingerprintRateLimitPoints: 3,
        orderQueryRateLimitPoints: 30,
    },
}))

jest.mock("@/lib/upstash-redis", () => ({ redis: {} }))
jest.mock("@upstash/ratelimit", () => {
    const limit = jest.fn()
    return {
        mockLimit: limit,
        Ratelimit: Object.assign(jest.fn(() => ({ limit })), { slidingWindow: jest.fn() }),
    }
})

const { mockLimit } = jest.requireMock<{ mockLimit: jest.Mock }>("@upstash/ratelimit")

function request(ip: string): NextRequest {
    return { headers: new Headers({ "x-forwarded-for": ip }) } as NextRequest
}

beforeEach(() => mockLimit.mockReset())

it("honors either shared counter exceeding its limit", async () => {
    mockLimit.mockResolvedValueOnce({ success: true }).mockResolvedValueOnce({ success: false })

    const response = await checkOrderCreateRateLimit(request("192.0.2.1"), "device")

    expect(response?.status).toBe(429)
    expect(mockLimit).toHaveBeenNthCalledWith(1, "192.0.2.1")
    expect(mockLimit).toHaveBeenNthCalledWith(2, "device")
})

it.each(["timeout", "error"])("uses the local fingerprint limit on Redis %s", async (failure) => {
    if (failure === "timeout") {
        mockLimit.mockResolvedValue({ success: true, reason: "timeout" })
    } else {
        mockLimit.mockRejectedValue(new Error("Redis unavailable"))
    }

    for (let i = 1; i <= 3; i++) {
        expect(await checkOrderCreateRateLimit(request(`198.51.100.${i}`), failure)).toBeNull()
    }
    expect((await checkOrderCreateRateLimit(request("198.51.100.4"), failure))?.status).toBe(429)
})

it("retains the recent fingerprint count when Redis becomes unavailable", async () => {
    mockLimit.mockResolvedValue({ success: true })
    for (let i = 1; i <= 3; i++) {
        expect(await checkOrderCreateRateLimit(request(`203.0.113.${i}`), "redis-transition")).toBeNull()
    }

    mockLimit.mockResolvedValue({ success: true, reason: "timeout" })
    expect((await checkOrderCreateRateLimit(request("203.0.113.4"), "redis-transition"))?.status).toBe(429)

    mockLimit.mockResolvedValue({ success: true })
    expect(await checkOrderCreateRateLimit(request("203.0.113.5"), "redis-transition")).toBeNull()
})
