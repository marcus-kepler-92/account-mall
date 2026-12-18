import { canTransition, assertTransition, InvalidTransitionError } from "@/lib/order-state-machine"

describe("order state machine", () => {
  it("allows PENDING → COMPLETED for NORMAL/AUTO_FETCH only", () => {
    expect(canTransition("PENDING", "COMPLETED", "NORMAL")).toBe(true)
    expect(canTransition("PENDING", "COMPLETED", "AUTO_FETCH")).toBe(true)
    expect(canTransition("PENDING", "COMPLETED", "MANUAL")).toBe(false)
  })

  it("allows PENDING → AWAITING_FULFILLMENT for MANUAL only", () => {
    expect(canTransition("PENDING", "AWAITING_FULFILLMENT", "MANUAL")).toBe(true)
    expect(canTransition("PENDING", "AWAITING_FULFILLMENT", "NORMAL")).toBe(false)
  })

  it("allows AWAITING_FULFILLMENT → COMPLETED (skip PROCESSING)", () => {
    expect(canTransition("AWAITING_FULFILLMENT", "COMPLETED", "MANUAL")).toBe(true)
  })

  it("allows AWAITING_FULFILLMENT → PROCESSING and PROCESSING → COMPLETED", () => {
    expect(canTransition("AWAITING_FULFILLMENT", "PROCESSING", "MANUAL")).toBe(true)
    expect(canTransition("PROCESSING", "COMPLETED", "MANUAL")).toBe(true)
  })

  it("allows CLOSED from PENDING/AWAITING_FULFILLMENT/PROCESSING", () => {
    expect(canTransition("PENDING", "CLOSED", "NORMAL")).toBe(true)
    expect(canTransition("AWAITING_FULFILLMENT", "CLOSED", "MANUAL")).toBe(true)
    expect(canTransition("PROCESSING", "CLOSED", "MANUAL")).toBe(true)
  })

  it("allows COMPLETED → REFUNDED for all product types", () => {
    expect(canTransition("COMPLETED", "REFUNDED", "NORMAL")).toBe(true)
    expect(canTransition("COMPLETED", "REFUNDED", "AUTO_FETCH")).toBe(true)
    expect(canTransition("COMPLETED", "REFUNDED", "MANUAL")).toBe(true)
  })

  it("allows AWAITING_FULFILLMENT/PROCESSING → REFUNDED for MANUAL only (admin cancel)", () => {
    expect(canTransition("AWAITING_FULFILLMENT", "REFUNDED", "MANUAL")).toBe(true)
    expect(canTransition("PROCESSING", "REFUNDED", "MANUAL")).toBe(true)
    expect(canTransition("AWAITING_FULFILLMENT", "REFUNDED", "NORMAL")).toBe(false)
    expect(canTransition("PROCESSING", "REFUNDED", "AUTO_FETCH")).toBe(false)
  })

  it("rejects REFUNDED from unpaid / closed states", () => {
    expect(canTransition("PENDING", "REFUNDED", "NORMAL")).toBe(false)
    expect(canTransition("PENDING", "REFUNDED", "MANUAL")).toBe(false)
    expect(canTransition("CLOSED", "REFUNDED", "NORMAL")).toBe(false)
  })

  it("rejects REFUNDED → anything (terminal)", () => {
    expect(canTransition("REFUNDED", "COMPLETED", "NORMAL")).toBe(false)
    expect(canTransition("REFUNDED", "CLOSED", "MANUAL")).toBe(false)
    expect(canTransition("REFUNDED", "PENDING", "NORMAL")).toBe(false)
  })

  it("rejects other COMPLETED → X and CLOSED → anything", () => {
    expect(canTransition("COMPLETED", "PROCESSING", "MANUAL")).toBe(false)
    expect(canTransition("COMPLETED", "CLOSED", "NORMAL")).toBe(false)
    expect(canTransition("CLOSED", "PENDING", "MANUAL")).toBe(false)
  })

  it("assertTransition throws InvalidTransitionError on illegal", () => {
    expect(() => assertTransition("COMPLETED", "PENDING", "NORMAL")).toThrow(InvalidTransitionError)
  })

  it("assertTransition no-throw on legal", () => {
    expect(() => assertTransition("PENDING", "COMPLETED", "NORMAL")).not.toThrow()
  })
})
