import type { Prisma } from "@prisma/client"

export class PurchaseLimitError extends Error {
  constructor(message: string, readonly orderNo?: string) {
    super(message)
  }
}

export async function enforcePurchaseLimit(tx: Prisma.TransactionClient, params: {
  productId: string
  email: string
  fingerprintHash: string | null
  clientIp: string
  limitQuantity: number | null
  quantity: number
}) {
  const { productId, fingerprintHash, clientIp, limitQuantity, quantity } = params
  if (limitQuantity === null) return

  const limitMessage = `该商品限购 ${limitQuantity} 件。`
  if (quantity > limitQuantity) throw new PurchaseLimitError(limitMessage)

  const email = params.email.trim().toLowerCase()
  const identity: Prisma.OrderWhereInput[] = [{ email }]

  // Acquire the email lock before the optional fingerprint/IP lock. Each lock
  // covers exactly one matching branch of the purchase history query.
  const emailKey = JSON.stringify([productId, email])
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(174178003, hashtext(${emailKey}))`
  if (fingerprintHash && clientIp !== "unknown") {
    const deviceKey = JSON.stringify([productId, fingerprintHash, clientIp])
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(174178004, hashtext(${deviceKey}))`
    identity.push({ fingerprintHash, clientIp })
  }

  const where: Prisma.OrderWhereInput = {
    productId,
    status: { in: ["PENDING", "AWAITING_FULFILLMENT", "PROCESSING", "COMPLETED"] },
    OR: identity,
  }
  const { _sum } = await tx.order.aggregate({ where, _sum: { quantity: true } })
  const used = _sum.quantity ?? 0
  if (used + quantity <= limitQuantity) return

  const ownOrder = used >= limitQuantity
    ? await tx.order.findFirst({
        where: { ...where, email },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { orderNo: true },
      })
    : null
  throw new PurchaseLimitError(
    `该商品限购 ${limitQuantity} 件，已有订单占用 ${used} 件，本次最多可买 ${Math.max(0, limitQuantity - used)} 件。`,
    ownOrder?.orderNo,
  )
}
