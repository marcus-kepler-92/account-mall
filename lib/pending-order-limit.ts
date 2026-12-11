import type { Prisma } from "@prisma/client"
import { config } from "@/lib/config"
import { MAX_PENDING_ORDERS_PER_IP } from "@/lib/rate-limit"

export class PendingOrderLimitError extends Error {}

export async function enforcePendingOrderLimit(
    tx: Prisma.TransactionClient,
    clientIp: string,
    reservation?: {
        productId: string
        fingerprintHash: string | null
        quantity: number
        maxQuantity: number
    },
) {
    if (config.nodeEnv !== "production") return

    // All paid paths acquire the IP lock before the product/fingerprint lock.
    if (clientIp !== "unknown") {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(174178001, hashtext(${clientIp}))`
        const count = await tx.order.count({ where: { clientIp, status: "PENDING" } })
        if (count >= MAX_PENDING_ORDERS_PER_IP) {
            throw new PendingOrderLimitError("待支付订单过多，请先完成已有订单或等待订单过期。")
        }
    }

    if (reservation?.fingerprintHash) {
        const { productId, fingerprintHash, quantity, maxQuantity } = reservation
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(174178002, hashtext(${`${productId}:${fingerprintHash}`}))`
        const { _sum } = await tx.order.aggregate({
            where: { productId, fingerprintHash, status: "PENDING" },
            _sum: { quantity: true },
        })
        if ((_sum.quantity ?? 0) + quantity > maxQuantity) {
            throw new PendingOrderLimitError("该商品的待支付件数已达上限，请先完成已有订单或等待订单过期。")
        }
    }
}
