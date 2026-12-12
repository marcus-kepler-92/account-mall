/**
 * @jest-environment jsdom
 */
import { track } from "@vercel/analytics"
import { trackEvent } from "@/lib/analytics"

jest.mock("@vercel/analytics", () => ({ track: jest.fn() }))

describe("trackEvent", () => {
  afterEach(() => {
    delete window.clarity
    jest.clearAllMocks()
  })

  it("sends payment_initiated to Vercel and to Clarity with filterable tags", () => {
    const clarity = jest.fn()
    window.clarity = clarity
    trackEvent("payment_initiated", { productName: "Apple ID 美区", amount: 12.5, paymentMethod: "alipay" })

    expect(track).toHaveBeenCalledWith("payment_initiated", { productName: "Apple ID 美区", amount: 12.5, paymentMethod: "alipay" })
    expect(clarity.mock.calls).toEqual([
      ["set", "product", "Apple ID 美区"],
      ["set", "payment_method", "alipay"],
      ["event", "payment_initiated"],
      ["upgrade", "payment_initiated"],
    ])
  })

  it("does not send order id or amount to Clarity", () => {
    const clarity = jest.fn()
    window.clarity = clarity
    trackEvent("order_completed", { orderId: "ord_123", productName: "P", amount: 9, isFree: false })

    expect(clarity.mock.calls).toEqual([
      ["set", "product", "P"],
      ["set", "order_free", "false"],
      ["event", "order_completed"],
      ["upgrade", "order_completed"],
    ])
    expect(JSON.stringify(clarity.mock.calls)).not.toContain("ord_123")
  })

  it("skips empty tag values", () => {
    const clarity = jest.fn()
    window.clarity = clarity
    trackEvent("payment_initiated", { productName: "", amount: 1, paymentMethod: "wxpay" })
    expect(clarity).not.toHaveBeenCalledWith("set", "product", "")
  })

  it("still tracks with Vercel when Clarity is not loaded", () => {
    trackEvent("order_completed", { orderId: "o", productName: "P", amount: 0, isFree: true })
    expect(track).toHaveBeenCalledTimes(1)
  })

  it("swallows Clarity errors so checkout is not interrupted", () => {
    window.clarity = () => { throw new Error("boom") }
    expect(() =>
      trackEvent("payment_initiated", { productName: "P", amount: 1, paymentMethod: "alipay" }),
    ).not.toThrow()
    expect(track).toHaveBeenCalledTimes(1)
  })
})
