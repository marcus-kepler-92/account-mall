/**
 * Integration tests: purchase limit check in POST /api/orders.
 */
import { type NextRequest } from "next/server"
import { POST } from "@/app/api/orders/route"
import { prismaMock } from "../../__mocks__/prisma"
import { Prisma } from "@prisma/client"

jest.mock("@/lib/prisma", () => {
  const { prismaMock } = require("../../__mocks__/prisma")
  return { __esModule: true, prisma: prismaMock }
})

jest.mock("@/lib/auth-guard", () => ({
  __esModule: true,
  getAdminSession: jest.fn(),
}))

jest.mock("better-auth/crypto", () => ({
  __esModule: true,
  hashPassword: jest.fn().mockResolvedValue("hashed-pw"),
}))

jest.mock("@/lib/rate-limit", () => ({
  __esModule: true,
  checkOrderCreateRateLimit: jest.fn().mockResolvedValue(null),
  getClientIp: jest.fn().mockReturnValue("1.2.3.4"),
  MAX_PENDING_ORDERS_PER_IP: 3,
}))

jest.mock("@/lib/get-payment-url", () => ({
  getPaymentUrlForOrder: jest.fn().mockReturnValue("https://pay.example.com/pay"),
}))

jest.mock("@/lib/config", () => {
  const mock = {
    nodeEnv: "test" as string,
    siteUrl: "http://localhost:3000",
    basePromoDiscountPercent: 5,
    autoFetchMaxQuantityPerOrder: 1,
    autoFetchCooldownHours: 24,
    autoFetchSourceUrls: ["https://source.example.com"],
    exitDiscountSecret: undefined as string | undefined,
  }
  ;(global as { __configMockPL?: typeof mock }).__configMockPL = mock
  return { config: mock, getConfig: () => mock }
})

jest.mock("@/lib/complete-pending-order", () => ({ completePendingOrder: jest.fn() }))
jest.mock("@/lib/order-success-token", () => ({
  createOrderSuccessToken: jest.fn().mockReturnValue("mock-token"),
}))
jest.mock("@/lib/scrape-shared-accounts", () => ({
  scrapeMultipleUrls: jest.fn().mockResolvedValue([]),
}))
jest.mock("@/lib/exit-discount", () => ({
  verifyExitDiscountToken: jest.fn().mockReturnValue({ valid: false }),
}))

function getConfig() {
  return (global as { __configMockPL?: Record<string, unknown> }).__configMockPL!
}

function makeNormalProduct(overrides?: Record<string, unknown>) {
  return {
    id: "prod_normal",
    name: "Normal Product",
    slug: "normal-product",
    summary: null,
    description: null,
    image: null,
    price: new Prisma.Decimal("29.90"),
    maxQuantity: 10,
    status: "ACTIVE",
    productType: "NORMAL",
    sourceUrl: null,
    validityHours: null,
    allowAccountSwitch: false,
    accountSwitchLimit: 1,
    couponEnabled: false,
    riskWarningEnabled: false,
    riskWarningTitle: null,
    riskWarningContent: null,
    riskWarningCountdown: null,
    riskWarningConfirmText: null,
    sortOrder: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    purchaseLimitEnabled: false,
    purchaseLimitQuantity: 1,
    ...overrides,
  } as any
}

function makeAutoFetchProduct(overrides?: Record<string, unknown>) {
  return {
    id: "prod_af",
    name: "AutoFetch Product",
    slug: "autofetch-product",
    summary: null,
    description: null,
    image: null,
    price: new Prisma.Decimal("0"),
    maxQuantity: 1,
    status: "ACTIVE",
    productType: "AUTO_FETCH",
    sourceUrl: "https://source.example.com",
    validityHours: 24,
    allowAccountSwitch: true,
    accountSwitchLimit: 1,
    couponEnabled: false,
    riskWarningEnabled: false,
    riskWarningTitle: null,
    riskWarningContent: null,
    riskWarningCountdown: null,
    riskWarningConfirmText: null,
    sortOrder: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    purchaseLimitEnabled: false,
    purchaseLimitQuantity: 1,
    ...overrides,
  } as any
}

function makeRequest(body: unknown): NextRequest {
  return {
    json: async () => body,
    cookies: { get: () => undefined },
  } as unknown as NextRequest
}

const BASE_BODY = {
  productId: "prod_normal",
  email: "user@example.com",
  orderPassword: "password123",
  quantity: 1,
  paymentMethod: "alipay",
}

describe("POST /api/orders — purchase limit check", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    getConfig().nodeEnv = "test"
    prismaMock.user.findFirst.mockResolvedValue(null)
  })

  function mockOrderTransaction(used: number, ownOrderNo?: string) {
    const create = jest.fn().mockResolvedValue({ id: "order-id", orderNo: "order-no", amount: 29.9 })
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      order: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { quantity: used } }),
        findFirst: jest.fn().mockResolvedValue(ownOrderNo ? { orderNo: ownOrderNo } : null),
        create,
      },
      card: {
        findMany: jest.fn().mockResolvedValue([{ id: "card" }]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        create: jest.fn().mockResolvedValue({ id: "card" }),
      },
    }
    ;(prismaMock.$transaction as jest.Mock).mockImplementation((run) => run(tx))
    return tx
  }

  it("does not query product quota when the limit is disabled", async () => {
    prismaMock.product.findUnique.mockResolvedValue(makeNormalProduct())
    prismaMock.order.count.mockResolvedValue(0)
    prismaMock.card.count.mockResolvedValue(1)
    const tx = mockOrderTransaction(0)

    const response = await POST(makeRequest(BASE_BODY))

    expect(response.status).toBe(200)
    expect(tx.order.aggregate).not.toHaveBeenCalled()
  })

  it("lets an order use the last available unit", async () => {
    prismaMock.product.findUnique.mockResolvedValue(
      makeNormalProduct({ purchaseLimitEnabled: true, purchaseLimitQuantity: 2 }),
    )
    prismaMock.card.count.mockResolvedValue(1)
    const tx = mockOrderTransaction(1)

    const response = await POST(makeRequest(BASE_BODY))

    expect(response.status).toBe(200)
    expect(tx.order.create).toHaveBeenCalledTimes(1)
    expect(prismaMock.$transaction).toHaveBeenCalledWith(
      expect.any(Function),
      { isolationLevel: "ReadCommitted" },
    )
  })

  it.each([
    [0, 0, 200],
    [0, 1, 429],
    [30, 0, 200],
    [30, 1, 429],
  ])("checks and creates an auto-fetch order in one transaction (price %s, used %s)", async (price, used, status) => {
    prismaMock.product.findUnique.mockResolvedValue(makeAutoFetchProduct({
      price: new Prisma.Decimal(price),
      purchaseLimitEnabled: true,
    }))
    prismaMock.accountBlacklist.findMany.mockResolvedValue([])
    const { scrapeMultipleUrls } = jest.requireMock("@/lib/scrape-shared-accounts")
    scrapeMultipleUrls.mockResolvedValue([
      { account: "fixture@example.com", password: "fixture", region: "US", status: "valid" },
    ])
    const tx = mockOrderTransaction(used, "own-test-order")

    const response = await POST(makeRequest({ ...BASE_BODY, productId: "prod_af" }))

    expect(response.status).toBe(status)
    expect(tx.order.aggregate).toHaveBeenCalled()
    expect(tx.order.create).toHaveBeenCalledTimes(status === 200 ? 1 : 0)
    expect(tx.card.create).toHaveBeenCalledTimes(status === 200 ? 1 : 0)
    if (status === 429) expect((await response.json()).orderNo).toBe("own-test-order")
  })

  describe("normal product with a two-unit limit", () => {
    function mockPurchaseTransactions(previousQuantities: number[] = []) {
      const purchased = [...previousQuantities]
      const create = jest.fn(async ({ data }: { data: { quantity: number } }) => {
        purchased.push(data.quantity)
        return { id: "order-id", orderNo: "order-no", amount: 29.9 }
      })
      let lock = Promise.resolve()
      prismaMock.product.findUnique.mockResolvedValue(
        makeNormalProduct({ purchaseLimitEnabled: true, purchaseLimitQuantity: 2 }),
      )
      prismaMock.order.count.mockResolvedValueOnce(0).mockResolvedValueOnce(previousQuantities.length)
      prismaMock.order.count.mockResolvedValue(0)
      prismaMock.card.count.mockResolvedValue(10)
      ;(prismaMock.$transaction as jest.Mock).mockImplementation(async (run) => {
        let release: (() => void) | undefined
        try {
          return await run({
            $executeRaw: async () => {
              const previous = lock
              lock = new Promise<void>((resolve) => { release = resolve })
              await previous
            },
            order: {
              aggregate: async () => ({ _sum: { quantity: purchased.reduce((a, b) => a + b, 0) } }),
              findFirst: async () => null,
              create,
            },
            card: {
              findMany: async ({ take }: { take: number }) =>
                Array.from({ length: take }, (_, id) => ({ id: String(id) })),
              updateMany: async ({ where }: { where: { id: { in: string[] } } }) =>
                ({ count: where.id.in.length }),
            },
          })
        } finally {
          release?.()
        }
      })
      return create
    }

    it("rejects a first order whose quantity exceeds the limit", async () => {
      const create = mockPurchaseTransactions()
      const response = await POST(makeRequest({ ...BASE_BODY, quantity: 3 }))
      expect(response.status).toBe(429)
      expect(create).not.toHaveBeenCalled()
    })

    it("counts a previous two-unit order as two units", async () => {
      const create = mockPurchaseTransactions([2])
      const response = await POST(makeRequest(BASE_BODY))
      expect(response.status).toBe(429)
      expect(create).not.toHaveBeenCalled()
    })

    it("allows only one concurrent order when both would exceed the remaining units", async () => {
      const create = mockPurchaseTransactions([1])
      const responses = await Promise.all([POST(makeRequest(BASE_BODY)), POST(makeRequest(BASE_BODY))])
      expect(responses.map(({ status }) => status).sort()).toEqual([200, 429])
      expect(create).toHaveBeenCalledTimes(1)
    })

  })
})
