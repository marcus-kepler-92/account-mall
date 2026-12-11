import { enforcePurchaseLimit, PurchaseLimitError } from "@/lib/purchase-limit"
import { prismaMock } from "../__mocks__/prisma"

const BASE_PARAMS = {
  productId: "product",
  email: " BUYER@example.com ",
  fingerprintHash: null,
  clientIp: "192.0.2.1",
  limitQuantity: 3,
  quantity: 1,
}

function mockPurchasedUnits(quantity: number | null) {
  const aggregate = prismaMock.order.aggregate as jest.Mock
  aggregate.mockResolvedValue({ _sum: { quantity } })
  return aggregate
}

it("skips quota locks and queries on a product with no limit", async () => {
  await enforcePurchaseLimit(prismaMock, { ...BASE_PARAMS, limitQuantity: null })

  expect(prismaMock.$executeRaw).not.toHaveBeenCalled()
  expect(prismaMock.order.aggregate).not.toHaveBeenCalled()
})

it("sums units only for the product, relevant order states and matching buyer", async () => {
  const aggregate = mockPurchasedUnits(null)

  await enforcePurchaseLimit(prismaMock, BASE_PARAMS)

  expect(prismaMock.$executeRaw).toHaveBeenCalledTimes(1)
  expect(prismaMock.$executeRaw.mock.calls[0][1]).toBe(JSON.stringify(["product", "buyer@example.com"]))
  expect(aggregate).toHaveBeenCalledWith({
    where: {
      productId: "product",
      status: { in: ["PENDING", "AWAITING_FULFILLMENT", "PROCESSING", "COMPLETED"] },
      OR: [{ email: "buyer@example.com" }],
    },
    _sum: { quantity: true },
  })
})

it("adds a lock and a history match for fingerprint and IP together", async () => {
  const aggregate = mockPurchasedUnits(0)

  await enforcePurchaseLimit(prismaMock, { ...BASE_PARAMS, fingerprintHash: "device" })

  expect(prismaMock.$executeRaw).toHaveBeenCalledTimes(2)
  expect(prismaMock.$executeRaw.mock.calls[1][1]).toBe(JSON.stringify(["product", "device", "192.0.2.1"]))
  expect(aggregate.mock.calls[0][0].where.OR).toEqual([
    { email: "buyer@example.com" },
    { fingerprintHash: "device", clientIp: "192.0.2.1" },
  ])
})

it("does not match by fingerprint alone when the IP is unknown", async () => {
  const aggregate = mockPurchasedUnits(0)

  await enforcePurchaseLimit(prismaMock, { ...BASE_PARAMS, fingerprintHash: "device", clientIp: "unknown" })

  expect(prismaMock.$executeRaw).toHaveBeenCalledTimes(1)
  expect(aggregate.mock.calls[0][0].where.OR).toEqual([{ email: "buyer@example.com" }])
})

it("reports the remaining units when the buyer requests too many", async () => {
  mockPurchasedUnits(2)

  await expect(enforcePurchaseLimit(prismaMock, { ...BASE_PARAMS, quantity: 2 }))
    .rejects.toThrow("本次最多可买 1 件")
  expect(prismaMock.order.findFirst).not.toHaveBeenCalled()
})

it("only looks up an existing order number for the same email", async () => {
  mockPurchasedUnits(3)
  const findFirst = prismaMock.order.findFirst as jest.Mock
  findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ orderNo: "own-order" })
  const params = { ...BASE_PARAMS, fingerprintHash: "device" }

  await expect(enforcePurchaseLimit(prismaMock, params)).rejects.toBeInstanceOf(PurchaseLimitError)
  expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ email: "buyer@example.com" }),
  }))
  await expect(enforcePurchaseLimit(prismaMock, params)).rejects.toMatchObject({ orderNo: "own-order" })
})
