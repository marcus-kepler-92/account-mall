import { NextRequest, NextResponse } from "next/server"
import { randomUUID } from "crypto"
import { prisma } from "@/lib/prisma"
import { hashPassword } from "better-auth/crypto"
import { getAdminSession } from "@/lib/auth-guard"
import { createOrderSchema, orderListQuerySchema } from "@/lib/validations/order"
import { getPaymentUrlForOrder } from "@/lib/get-payment-url"
import {
    checkOrderCreateRateLimit,
    getClientIp,
    MAX_PENDING_ORDERS_PER_IP,
} from "@/lib/rate-limit"
import { config } from "@/lib/config"
import { verifyExitDiscountToken, type ExitDiscountPayload } from "@/lib/exit-discount"
import { verifyCsToken } from "@/lib/cross-sell-token"
import { resolveCrossSellDiscounts } from "@/lib/cross-sell"
import { scrapeMultipleUrls } from "@/lib/scrape-shared-accounts"
import { sharedAccountToCardPayload, toCardContentJson, MANUAL_BLACKLIST_REASON } from "@/lib/auto-fetch-card"
import { createOrderSuccessToken } from "@/lib/order-success-token"
import { completePendingOrder } from "@/lib/complete-pending-order"
import { unauthorized, validationError, badRequest, invalidJsonBody, notFound, internalServerError } from "@/lib/api-response"
import { enforcePurchaseLimit, PurchaseLimitError } from "@/lib/purchase-limit"
import { enforcePendingOrderLimit, PendingOrderLimitError } from "@/lib/pending-order-limit"

/**
 * Generate a unique order number using UUID v4.
 * Implemented via Node's built-in crypto.randomUUID.
 */
export function generateOrderNo(): string {
    return randomUUID()
}

const DEFAULT_VALIDITY_HOURS = 24
// After waiting for an advisory lock, the quota query must see committed orders.
const ORDER_CREATE_TRANSACTION_OPTIONS = { isolationLevel: "ReadCommitted" } as const

function purchaseLimitResponse(error: PurchaseLimitError) {
    return NextResponse.json({ error: error.message, orderNo: error.orderNo }, { status: 429 })
}

class CardReservationError extends Error {
    constructor(readonly retryable = false) {
        super("Unable to reserve the requested cards")
    }
}

type ProductForAutoFetch = {
    id: string
    name: string
    price: unknown
    sourceUrl: string | null
    productType: string | null
    validityHours: number | null
    inventoryTracked?: boolean
}

/**
 * AUTO_FETCH 下单：支持免费（price=0）和收费（price>0）。
 * - 免费：直接创建 COMPLETED 订单 + SOLD 卡，返回 successToken
 * - 收费：创建 PENDING 订单 + RESERVED 卡，返回 paymentUrl
 */
async function createAutoFetchOrder(params: {
    productId: string
    product: ProductForAutoFetch
    email: string
    orderPassword: string
    clientIp: string
    price: number
    distributorId: string | null
    distributorDiscountPercent: number | null
    exitDiscountPercent: number | null
    exitDiscountMeta: string | null
    crossSellDiscountPercent: number | null
    crossSellPayload: { sourceOrderId: string; targetProductId: string; discountPercent: number } | null
    promoCode: string | null
    fingerprintHash: string | null
    paymentMethod: string
    purchaseLimitQuantity: number | null
}): Promise<NextResponse> {
    const { productId, product, email, orderPassword, clientIp, distributorId, distributorDiscountPercent, exitDiscountPercent, exitDiscountMeta, crossSellDiscountPercent, crossSellPayload, promoCode, fingerprintHash, paymentMethod } = params
    const sourceUrl = (product.sourceUrl?.trim() || config.autoFetchSourceUrls[0]?.trim()) ?? ""
    if (!sourceUrl) {
        return badRequest("该商品暂时无法领取，请联系客服。")
    }

    const isFreeAutoFetch = params.price === 0
    const purchaseLimit = {
        productId,
        email,
        fingerprintHash,
        clientIp,
        quantity: 1,
        limitQuantity: params.purchaseLimitQuantity,
    }

    if (config.nodeEnv === "development") {
        console.log("[AUTO_FETCH] sourceUrl:", sourceUrl)
    }
    const scrapedList = await scrapeMultipleUrls(sourceUrl)
    if (config.nodeEnv === "development") {
        console.log("[AUTO_FETCH] fetched accounts:", scrapedList.length)
        if (scrapedList.length > 0) {
            console.log("[AUTO_FETCH] 第一条账号:", JSON.stringify(scrapedList[0]))
        }
    }
    if (scrapedList.length === 0) {
        return badRequest("暂无可领取账号，请稍后再试。")
    }

    const expiryDate = new Date(Date.now() - config.blacklistExpiryHours * 60 * 60 * 1000)
    const blacklisted = await prisma.accountBlacklist.findMany({
        where: {
            productId,
            OR: [{ reason: MANUAL_BLACKLIST_REASON }, { createdAt: { gt: expiryDate } }],
        },
        select: { account: true },
    })
    const blackSet = new Set(blacklisted.map((b) => b.account))
    const available = scrapedList.filter((a) => !blackSet.has(a.account))
    if (available.length === 0) {
        return badRequest("暂无可用账号，请稍后再试。")
    }

    const picked = available[Math.floor(Math.random() * available.length)]
    const cardPayload = sharedAccountToCardPayload(picked)
    const cardContent = toCardContentJson(cardPayload)
    const passwordHash = await hashPassword(orderPassword)

    // Discounts are mutually exclusive: cross-sell takes precedence over all others
    const effectiveDistributorPct = crossSellDiscountPercent != null ? null : distributorDiscountPercent
    const effectiveExitPct = crossSellDiscountPercent != null ? null : exitDiscountPercent

    const originalAmount = params.price
    let amount = originalAmount
    if (effectiveDistributorPct != null) {
        amount = amount * (1 - effectiveDistributorPct / 100)
    }
    if (effectiveExitPct != null) {
        amount = amount * (1 - effectiveExitPct / 100)
    }
    if (crossSellDiscountPercent != null) {
        amount = amount * (1 - crossSellDiscountPercent / 100)
    }
    amount = Math.round(amount * 100) / 100
    if (amount < 0.01) amount = 0.01
    const discountPercentApplied = amount < originalAmount
        ? Math.round((1 - amount / originalAmount) * 10000) / 100
        : null

    // 计算有效期截止时间
    const validityHours = product.validityHours ?? DEFAULT_VALIDITY_HOURS
    const validityMs = validityHours * 60 * 60 * 1000

    if (isFreeAutoFetch) {
        // 免费流程：直接 COMPLETED + SOLD，立即计算 expiresAt
        const now = new Date()
        const expiresAt = new Date(now.getTime() + validityMs)

        let freeOrder: { orderNo: string }
        try {
            freeOrder = await prisma.$transaction(async (tx) => {
                await enforcePurchaseLimit(tx, purchaseLimit)
                const orderNo = generateOrderNo()
                const newOrder = await tx.order.create({
                    data: {
                        orderNo,
                        productId,
                        productNameSnapshot: product.name,
                        unitPriceSnapshot: 0,
                        email: email.trim().toLowerCase(),
                        passwordHash,
                        quantity: 1,
                        amount: 0,
                        status: "COMPLETED",
                        paidAt: now,
                        expiresAt,
                        ...(clientIp !== "unknown" && { clientIp }),
                        ...(distributorId && { distributorId }),
                        ...(promoCode && { promoCode }),
                        ...(fingerprintHash && { fingerprintHash }),
                    },
                })
                await tx.card.create({
                    data: {
                        productId,
                        content: cardContent,
                        status: "SOLD",
                        orderId: newOrder.id,
                        // AUTO_FETCH accounts are scraped at runtime; there is no procurement cost.
                        unitCost: 0,
                    },
                })
                if (crossSellPayload) {
                    await tx.crossSellUsage.create({
                        data: {
                            sourceOrderId: crossSellPayload.sourceOrderId,
                            targetOrderId: newOrder.id,
                            targetProductId: crossSellPayload.targetProductId,
                            discountPercent: crossSellPayload.discountPercent,
                        },
                    })
                }
                return { orderNo: newOrder.orderNo }
            }, ORDER_CREATE_TRANSACTION_OPTIONS)
        } catch (err) {
            if (err instanceof PurchaseLimitError) return purchaseLimitResponse(err)
            console.error("[AUTO_FETCH] 创建免费订单失败:", err)
            return internalServerError("领取失败，请稍后重试。")
        }

        const successToken = createOrderSuccessToken(freeOrder.orderNo)
        return NextResponse.json({
            orderNo: freeOrder.orderNo,
            amount: 0,
            paymentUrl: null,
            claimedAccount: cardPayload,
            expiresAt: expiresAt.toISOString(),
            ...(successToken && { successToken }),
        })
    } else {
        // 收费流程：PENDING + RESERVED，等待支付
        let paidOrder: { orderNo: string; orderId: string }
        try {
            paidOrder = await prisma.$transaction(async (tx) => {
                await enforcePendingOrderLimit(tx, clientIp, {
                    productId,
                    fingerprintHash,
                    quantity: 1,
                    maxQuantity: config.autoFetchMaxQuantityPerOrder,
                })
                await enforcePurchaseLimit(tx, purchaseLimit)
                const orderNo = generateOrderNo()
                const newOrder = await tx.order.create({
                    data: {
                        orderNo,
                        productId,
                        productNameSnapshot: product.name,
                        unitPriceSnapshot: params.price,
                        email: email.trim().toLowerCase(),
                        passwordHash,
                        quantity: 1,
                        amount,
                        status: "PENDING",
                        paymentMethod,
                        ...(clientIp !== "unknown" && { clientIp }),
                        ...(distributorId && { distributorId }),
                        ...(promoCode && { promoCode }),
                        ...(fingerprintHash && { fingerprintHash }),
                        ...(discountPercentApplied != null && { discountPercentApplied }),
                        ...(exitDiscountMeta && { exitDiscountMeta }),
                    },
                })
                await tx.card.create({
                    data: {
                        productId,
                        content: cardContent,
                        status: "RESERVED",
                        orderId: newOrder.id,
                        // AUTO_FETCH accounts are scraped at runtime; there is no procurement cost.
                        unitCost: 0,
                    },
                })
                if (crossSellPayload) {
                    await tx.crossSellUsage.create({
                        data: {
                            sourceOrderId: crossSellPayload.sourceOrderId,
                            targetOrderId: newOrder.id,
                            targetProductId: crossSellPayload.targetProductId,
                            discountPercent: crossSellPayload.discountPercent,
                        },
                    })
                }
                return { orderNo: newOrder.orderNo, orderId: newOrder.id }
            }, ORDER_CREATE_TRANSACTION_OPTIONS)
        } catch (err) {
            if (err instanceof PurchaseLimitError) return purchaseLimitResponse(err)
            if (err instanceof PendingOrderLimitError) {
                return NextResponse.json({ error: err.message }, { status: 429 })
            }
            console.error("[AUTO_FETCH] 创建收费订单失败:", err)
            return internalServerError("下单失败，请稍后重试。")
        }

        // Development 快捷通道（DEV_REAL_PAYMENT 打开时跳过，改走真实z-pay以便测试退款）
        if (config.nodeEnv === "development" && !config.devRealPayment) {
            const devResult = await completePendingOrder(paidOrder.orderNo)
            if (devResult.done) {
                const successToken = createOrderSuccessToken(paidOrder.orderNo)
                return NextResponse.json({
                    orderNo: paidOrder.orderNo,
                    amount,
                    paymentUrl: null,
                    ...(successToken && { successToken }),
                })
            }
        }

        // 获取支付链接
        const paymentUrl = getPaymentUrlForOrder({
            orderNo: paidOrder.orderNo,
            totalAmount: amount.toFixed(2),
            subject: product.name,
            paymentMethod,
        })

        return NextResponse.json({
            orderNo: paidOrder.orderNo,
            amount,
            paymentUrl,
        })
    }
}

/**
 * GET /api/orders
 * Admin only: list orders with pagination and filters.
 */
export async function GET(request: NextRequest) {
    const session = await getAdminSession()
    if (!session) {
        return unauthorized()
    }

    const { searchParams } = new URL(request.url)

    const rawQuery = {
        page: searchParams.get("page") ?? undefined,
        pageSize: searchParams.get("pageSize") ?? undefined,
        status: searchParams.get("status") ?? undefined,
        email: searchParams.get("email") ?? undefined,
        orderNo: searchParams.get("orderNo") ?? undefined,
        productId: searchParams.get("productId") ?? undefined,
        dateFrom: searchParams.get("dateFrom") ?? undefined,
        dateTo: searchParams.get("dateTo") ?? undefined,
    }

    const parsed = orderListQuerySchema.safeParse(rawQuery)
    if (!parsed.success) {
        return validationError(parsed.error.flatten())
    }

    const { page, pageSize, status, email, orderNo, productId, dateFrom, dateTo } = parsed.data

    let fromDate: Date | undefined
    let toDate: Date | undefined

    if (dateFrom) {
        const parsedDate = new Date(dateFrom)
        if (Number.isNaN(parsedDate.getTime())) {
            return badRequest(
                "Invalid dateFrom format. Expected a valid date string (e.g. YYYY-MM-DD).",
            )
        }
        fromDate = parsedDate
    }

    if (dateTo) {
        const parsedDate = new Date(dateTo)
        if (Number.isNaN(parsedDate.getTime())) {
            return badRequest(
                "Invalid dateTo format. Expected a valid date string (e.g. YYYY-MM-DD).",
            )
        }
        toDate = parsedDate
    }

    if (fromDate && toDate && fromDate > toDate) {
        return badRequest("dateFrom must be before or equal to dateTo")
    }

    const where: Record<string, unknown> = {}

    if (status && status !== "ALL") {
        where.status = status
    }
    if (email) {
        where.email = email.trim().toLowerCase()
    }
    if (orderNo) {
        where.orderNo = {
            contains: orderNo.trim(),
        }
    }
    if (productId) {
        where.productId = productId
    }
    if (fromDate || toDate) {
        const createdAt: { gte?: Date; lte?: Date } = {}
        if (fromDate) {
            createdAt.gte = fromDate
        }
        if (toDate) {
            createdAt.lte = toDate
        }
        where.createdAt = createdAt
    }

    const [orders, total] = await Promise.all([
        prisma.order.findMany({
            where,
            include: {
                product: {
                    select: {
                        id: true,
                        name: true,
                        price: true,
                    },
                },
                distributor: {
                    select: { id: true, name: true, distributorCode: true },
                },
                cards: {
                    select: {
                        status: true,
                    },
                },
            },
            orderBy: { createdAt: "desc" },
            skip: (page - 1) * pageSize,
            take: pageSize,
        }),
        prisma.order.count({ where }),
    ])

    const data = orders.map((order) => {
        const cardsCount = order.cards.length
        const reservedCardsCount = order.cards.filter((c) => c.status === "RESERVED").length
        const soldCardsCount = order.cards.filter((c) => c.status === "SOLD").length

        return {
            id: order.id,
            orderNo: order.orderNo,
            email: order.email,
            distributorId: order.distributorId,
            distributor: order.distributor ? { id: order.distributor.id, name: order.distributor.name, distributorCode: order.distributor.distributorCode } : null,
            product: {
                id: order.product.id,
                name: order.productNameSnapshot ?? order.product.name,
                price: Number(order.product.price),
            },
            quantity: order.quantity,
            amount: Number(order.amount),
            status: order.status,
            paidAt: order.paidAt,
            createdAt: order.createdAt,
            cardsCount,
            reservedCardsCount,
            soldCardsCount,
        }
    })

    return NextResponse.json({
        data,
        meta: {
            total,
            page,
            pageSize,
            totalPages: Math.ceil(total / pageSize) || 1,
        },
    })
}

/**
 * POST /api/orders
 * Create order and reserve cards.
 */
export async function POST(request: NextRequest) {
    if (config.nodeEnv === "production" && process.env.VERCEL_ENV !== "preview") {
        const origin = request.headers.get("origin")
        const fetchSite = request.headers.get("sec-fetch-site")
        if (origin !== new URL(config.siteUrl).origin || (fetchSite !== null && fetchSite !== "same-origin")) {
            return NextResponse.json({ error: "请从商城商品页面提交订单。" }, { status: 403 })
        }
    }

    let body: unknown
    try {
        body = await request.json()
    } catch {
        return invalidJsonBody()
    }

    const parsed = createOrderSchema.safeParse(body)
    if (!parsed.success) {
        return validationError(parsed.error.flatten())
    }

    const { productId, email, orderPassword, quantity, paymentMethod, promoCode: bodyPromoCode, exitDiscountToken, cs, fingerprintHash: rawFingerprintHash } = parsed.data
    const fingerprintHash = rawFingerprintHash?.trim() || null
    const clientIp = getClientIp(request)
    const rateLimitRes = await checkOrderCreateRateLimit(request, fingerprintHash)
    if (rateLimitRes) return rateLimitRes

    // 优惠码：用户主动填写，用于归因 + 折扣；受 couponEnabled 限制
    const couponCode = bodyPromoCode?.trim() || null
    // 推广码：分销商链路 cookie，仅用于归因，不受 couponEnabled 限制，不给折扣
    const affiliateCode = request.cookies?.get?.("distributor_promo_code")?.value?.trim() || null
    // 分销商查询用码：优先优惠码，其次推广码
    const lookupCode = couponCode || affiliateCode
    let distributorId: string | null = null
    let distributorDiscountPercent: number | null = null
    if (lookupCode) {
        const distributor = await prisma.user.findFirst({
            where: { distributorCode: lookupCode, role: "DISTRIBUTOR", disabledAt: null },
            select: { id: true, discountCodeEnabled: true, discountPercent: true },
        })
        if (!distributor) {
            // User-typed coupon codes return an error; affiliate cookies are silently ignored
            if (couponCode) return badRequest("优惠码无效")
            // Invalid/expired affiliate cookie — proceed without attribution
        } else {
            distributorId = distributor.id
            // 折扣仅在优惠码路径下生效；推广码仅归因，不给折扣
            if (couponCode && distributor.discountCodeEnabled) {
                let effectiveDiscount = config.basePromoDiscountPercent
                if (distributor.discountPercent != null) {
                    const adminPct = Number(distributor.discountPercent)
                    if (adminPct > effectiveDiscount && adminPct > 0 && adminPct <= 100) {
                        effectiveDiscount = adminPct
                    }
                }
                if (effectiveDiscount > 0) distributorDiscountPercent = effectiveDiscount
            }
        }
    }

    const product = await prisma.product.findUnique({
        where: { id: productId },
    })

    if (!product || product.status !== "ACTIVE") {
        return notFound("Product not found or unavailable")
    }

    const isFreeAutoFetch = product.productType === "AUTO_FETCH" && Number(product.price) === 0
    if (!isFreeAutoFetch && config.nodeEnv !== "development" && clientIp !== "unknown") {
        const pendingCount = await prisma.order.count({
            where: { status: "PENDING", clientIp },
        })
        if (pendingCount >= MAX_PENDING_ORDERS_PER_IP) {
            return NextResponse.json(
                { error: `You have ${pendingCount} unpaid order(s). Please pay or wait for them to expire before creating more.` },
                { status: 429 },
            )
        }
    }

    // 仅拦截手动填写的优惠码；推广码（cookie）不受此限制
    if (couponCode && !product.couponEnabled) {
        return badRequest("该商品不支持使用优惠码")
    }

    if (product.commissionMode === "NONE") {
        distributorId = null
    }

    const purchaseLimitQuantity = product.purchaseLimitEnabled ? product.purchaseLimitQuantity : null
    const productWithType = product as unknown as ProductForAutoFetch
    const isAutoFetch = productWithType.productType === "AUTO_FETCH"
    const isManual = productWithType.productType === "MANUAL"

    // MANUAL: validate variant ownership / activeness / stock, then proceed with a
    // dedicated create path. MANUAL orders are single-variant, single-unit; we
    // never touch the cards reservation logic.
    type ManualVariantSlice = { id: string; productId: string; name: string; price: unknown; isActive: boolean; stockQuantity: number }
    let manualVariant: ManualVariantSlice | null = null
    if (isManual) {
        if (!parsed.data.variantId) {
            return validationError({ variantId: ["MANUAL 商品必须选择规格"] })
        }
        const variant = await prisma.productVariant.findUnique({
            where: { id: parsed.data.variantId },
        })
        if (!variant || variant.productId !== productWithType.id) {
            return validationError({ variantId: ["规格不存在"] })
        }
        if (!variant.isActive) {
            return validationError({ variantId: ["该规格已停售"] })
        }
        // Stock-quantity check is gated by the product-level inventoryTracked
        // flag. Untracked MANUAL products are intentionally unbounded (代购 /
        // 定制 / 按需类商品 — 卖家手动控制是否接单)；sold-out display is
        // driven exclusively by variant.isActive.
        if (productWithType.inventoryTracked && variant.stockQuantity < 1) {
            return validationError({ variantId: ["该规格已售罄"] })
        }
        manualVariant = variant
    }

    const maxQty = isAutoFetch ? config.autoFetchMaxQuantityPerOrder : product.maxQuantity
    // MANUAL: single-unit purchase; ignore user-supplied quantity. Schema-level
    // quantity validation (min 1) stays in place for NORMAL / AUTO_FETCH.
    if (!isManual && (quantity < 1 || quantity > maxQty)) {
        return badRequest(`Quantity must be between 1 and ${maxQty}`)
    }

    // Exit intent 折扣：token 有效即解析，是否叠加视首单判断（AUTO_FETCH 和普通商品共用）
    let exitDiscountPercent: number | null = null
    let exitDiscountMeta: string | null = null
    let exitDiscountPayload: ExitDiscountPayload | null = null
    if (exitDiscountToken && config.exitDiscountSecret) {
        const verifyResult = verifyExitDiscountToken(exitDiscountToken, config.exitDiscountSecret)
        if (verifyResult.valid && verifyResult.payload.productId === productId) {
            // Exit discount is first-order only: skip if the email already has a completed order
            const priorOrder = await prisma.order.findFirst({
                where: { email: email.trim().toLowerCase(), status: "COMPLETED" },
                select: { id: true },
            })
            if (!priorOrder) {
                exitDiscountPayload = verifyResult.payload
                exitDiscountPercent = verifyResult.payload.discountPercent
                exitDiscountMeta = JSON.stringify({
                    productId: verifyResult.payload.productId,
                    visitorId: verifyResult.payload.visitorId,
                    fingerprintHash: verifyResult.payload.fingerprintHash,
                    ip: verifyResult.payload.ip,
                    discountPercent: verifyResult.payload.discountPercent,
                })
            }
        }
    }

    // Cross-sell discount: token carries only sourceOrderId; eligibility and
    // discount percent are resolved via resolveCrossSellDiscounts (HMAC + source
    // order COMPLETED + setting enabled + TTL from paidAt + eligible target +
    // CrossSellUsage unique). On top of that, the buyer email must match the
    // source order's email — defense against shared tokens (URL token leak
    // shouldn't let a stranger claim a discount on someone else's order).
    let crossSellDiscountPercent: number | null = null
    let crossSellPayload: { sourceOrderId: string; targetProductId: string; discountPercent: number } | null = null
    if (cs) {
        const csVerify = verifyCsToken(cs)
        if (csVerify.valid && csVerify.payload) {
            const sourceOrderId = csVerify.payload.sourceOrderId
            const sourceOrder = await prisma.order.findUnique({
                where: { id: sourceOrderId },
                select: { email: true },
            })
            if (sourceOrder?.email === email.trim().toLowerCase()) {
                const discountPercent = (await resolveCrossSellDiscounts(cs, [productId])).get(productId) ?? null
                if (discountPercent != null) {
                    crossSellDiscountPercent = discountPercent
                    crossSellPayload = {
                        sourceOrderId,
                        targetProductId: productId,
                        discountPercent,
                    }
                }
            }
        }
        // Invalid / expired / used / wrong email: silently skip discount, proceed at full price
    }

    // ─── AUTO_FETCH：实时爬取，随机取一个账号，单次领取 ─────────────────────────
    if (isAutoFetch) {
        const autoFetchPrice = Number(product.price)
        return createAutoFetchOrder({
            productId,
            product: productWithType,
            email,
            orderPassword,
            clientIp,
            price: autoFetchPrice,
            distributorId,
            distributorDiscountPercent,
            exitDiscountPercent,
            exitDiscountMeta,
            crossSellDiscountPercent,
            crossSellPayload,
            promoCode: lookupCode,
            fingerprintHash,
            paymentMethod,
            purchaseLimitQuantity,
        })
    }

    // ─── MANUAL：单 SKU、单数量、人工发卡。不预占卡，不叠加 cross-sell / exit-discount。 ──
    // Stock is decremented at payment success (Task 8); closed orders restore stock (Task 9).
    if (isManual && manualVariant) {
        const variantPrice = Number(manualVariant.price)
        // Distributor discount still applies; exit-discount and cross-sell are intentionally skipped
        // for the MANUAL channel (different fulfillment path; covered explicitly in Task 15).
        const originalAmount = variantPrice
        let amount = originalAmount
        let discountPercentApplied: number | null = null
        if (distributorDiscountPercent != null) {
            amount = amount * (1 - distributorDiscountPercent / 100)
        }
        if (amount < originalAmount) {
            discountPercentApplied = Math.round((1 - amount / originalAmount) * 10000) / 100
        }
        const amountRounded = Math.round(amount * 100) / 100
        if (amountRounded <= 0 || amountRounded > 999_999.99) {
            return badRequest("Invalid order amount")
        }

        const passwordHash = await hashPassword(orderPassword)
        const orderNo = generateOrderNo()

        let manualOrder
        try {
            const data = {
                orderNo,
                productId,
                productNameSnapshot: product.name,
                variantId: manualVariant.id,
                variantNameSnapshot: manualVariant.name,
                unitPriceSnapshot: variantPrice,
                email: email.trim().toLowerCase(),
                passwordHash,
                quantity: 1,
                amount: amountRounded,
                ...(discountPercentApplied != null && { discountPercentApplied }),
                status: "PENDING" as const,
                paymentMethod,
                ...(clientIp !== "unknown" && { clientIp }),
                ...(distributorId && { distributorId }),
                ...(lookupCode && { promoCode: lookupCode }),
                ...(fingerprintHash && { fingerprintHash }),
            }
            if (config.nodeEnv === "production") {
                manualOrder = await prisma.$transaction(async (tx) => {
                    await enforcePendingOrderLimit(tx, clientIp)
                    return tx.order.create({ data })
                }, ORDER_CREATE_TRANSACTION_OPTIONS)
            } else {
                manualOrder = await prisma.order.create({ data })
            }
        } catch (err) {
            if (err instanceof PendingOrderLimitError) {
                return NextResponse.json({ error: err.message }, { status: 429 })
            }
            console.error("[MANUAL] 创建订单失败:", err)
            return internalServerError("Failed to create order")
        }

        // Development shortcut mirrors NORMAL/AUTO_FETCH for E2E parity
        // (DEV_REAL_PAYMENT 打开时跳过，改走真实z-pay)
        if (config.nodeEnv === "development" && !config.devRealPayment) {
            const devResult = await completePendingOrder(manualOrder.orderNo)
            if (devResult.done) {
                const successToken = createOrderSuccessToken(manualOrder.orderNo)
                return NextResponse.json({
                    orderNo: manualOrder.orderNo,
                    amount: amountRounded,
                    paymentUrl: null,
                    ...(successToken && { successToken }),
                })
            }
        }

        const paymentUrl = getPaymentUrlForOrder({
            orderNo: manualOrder.orderNo,
            totalAmount: amountRounded.toFixed(2),
            subject: `${product.name} - ${manualVariant.name}`,
            paymentMethod,
        })

        return NextResponse.json({
            orderNo: manualOrder.orderNo,
            amount: amountRounded,
            paymentUrl: paymentUrl ?? null,
        })
    }

    // ─── 普通商品：校验库存与金额 ─────────────────────────────────────────────
    const unsoldCount = await prisma.card.count({
        where: { productId, status: "UNSOLD" },
    })

    if (unsoldCount < quantity) {
        return badRequest(`Insufficient stock. Available: ${unsoldCount}`)
    }

    // Discounts are mutually exclusive: cross-sell takes precedence over all others
    if (crossSellDiscountPercent != null) {
        distributorDiscountPercent = null
        exitDiscountPercent = null
        exitDiscountPayload = null   // prevent ExitDiscountUsage from being written
    }

    const originalAmount = Number(product.price) * quantity
    let amount = originalAmount
    let discountPercentApplied: number | null = null
    if (distributorDiscountPercent != null) {
        amount = amount * (1 - distributorDiscountPercent / 100)
    }
    if (exitDiscountPercent != null) {
        amount = amount * (1 - exitDiscountPercent / 100)
    }
    if (crossSellDiscountPercent != null) {
        amount = amount * (1 - crossSellDiscountPercent / 100)
    }
    if (amount < originalAmount) {
        discountPercentApplied = Math.round((1 - amount / originalAmount) * 10000) / 100
    }
    const amountRounded = Math.round(amount * 100) / 100
    if (amountRounded <= 0 || amountRounded > 999_999.99) {
        return badRequest("Invalid order amount")
    }
    const passwordHash = await hashPassword(orderPassword)

    // Retry stock contention or an order number collision in a fresh transaction.
    const MAX_RETRIES = 3
    let order
    let retries = 0

    while (retries < MAX_RETRIES) {
        try {
            order = await prisma.$transaction(async (tx) => {
                await enforcePendingOrderLimit(tx, clientIp, {
                    productId,
                    fingerprintHash,
                    quantity,
                    maxQuantity: product.maxQuantity,
                })
                await enforcePurchaseLimit(tx, {
                    productId,
                    email,
                    fingerprintHash,
                    clientIp,
                    quantity,
                    limitQuantity: purchaseLimitQuantity,
                })
                const orderNo = generateOrderNo()

                const newOrder = await tx.order.create({
                    data: {
                        orderNo,
                        productId,
                        productNameSnapshot: product.name,
                        unitPriceSnapshot: Number(product.price),
                        ...(distributorId && { distributorId }),
                        email: email.trim().toLowerCase(),
                        passwordHash,
                        quantity,
                        amount: amountRounded,
                        ...(discountPercentApplied != null && { discountPercentApplied }),
                        status: "PENDING",
                        paymentMethod,
                        ...(clientIp !== "unknown" && { clientIp }),
                        ...(fingerprintHash && { fingerprintHash }),
                        ...(exitDiscountMeta && { exitDiscountMeta }),
                    },
                })

                const cardsToReserve = await tx.card.findMany({
                    where: { productId, status: "UNSOLD" },
                    take: quantity,
                    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
                    select: { id: true },
                })

                if (cardsToReserve.length < quantity) {
                    throw new CardReservationError()
                }

                const reserved = await tx.card.updateMany({
                    where: { id: { in: cardsToReserve.map((c) => c.id) }, status: "UNSOLD" },
                    data: { status: "RESERVED", orderId: newOrder.id },
                })
                if (reserved.count !== quantity) {
                    throw new CardReservationError(true)
                }

                if (exitDiscountPayload) {
                    await tx.exitDiscountUsage.create({
                        data: {
                            productId: exitDiscountPayload.productId,
                            orderId: newOrder.id,
                            visitorId: exitDiscountPayload.visitorId,
                            fingerprintHash: exitDiscountPayload.fingerprintHash,
                            ip: exitDiscountPayload.ip,
                        },
                    })
                }

                if (crossSellPayload) {
                    await tx.crossSellUsage.create({
                        data: {
                            sourceOrderId: crossSellPayload.sourceOrderId,
                            targetOrderId: newOrder.id,
                            targetProductId: crossSellPayload.targetProductId,
                            discountPercent: crossSellPayload.discountPercent,
                        },
                    })
                }

                return newOrder
            }, ORDER_CREATE_TRANSACTION_OPTIONS)
            break // Success, exit retry loop
        } catch (error: unknown) {
            if (error instanceof PurchaseLimitError) return purchaseLimitResponse(error)
            if (error instanceof PendingOrderLimitError) {
                return NextResponse.json({ error: error.message }, { status: 429 })
            }
            if (error instanceof CardReservationError) {
                if (error.retryable && ++retries < MAX_RETRIES) continue
                return NextResponse.json({ error: "库存不足，请刷新后重试。" }, { status: 409 })
            }
            // Check if it's a unique constraint violation on orderNo (extremely rare with UUID)
            if (
                error &&
                typeof error === "object" &&
                "code" in error &&
                error.code === "P2002" &&
                "meta" in error &&
                error.meta &&
                typeof error.meta === "object" &&
                "target" in error.meta &&
                Array.isArray(error.meta.target) &&
                error.meta.target.includes("orderNo")
            ) {
                retries++
                if (retries >= MAX_RETRIES) {
                    return internalServerError("Failed to create order after retries. Please try again.")
                }
                // Wait a short random time before retry (shouldn't be needed with UUID)
                await new Promise((resolve) => setTimeout(resolve, Math.random() * 50))
                continue
            }
            // Re-throw other errors
            throw error
        }
    }

    if (!order) {
        return internalServerError("Failed to create order")
    }

    // Development: complete order immediately and return successToken so frontend redirects to success page
    // (DEV_REAL_PAYMENT 打开时跳过，改走真实z-pay以便测试退款)
    if (config.nodeEnv === "development" && !config.devRealPayment) {
        const result = await completePendingOrder(order.orderNo)
        if (!result.done) {
            return internalServerError(result.error ?? "Failed to complete order")
        }
        const successToken = createOrderSuccessToken(result.orderNo)
        return NextResponse.json({
            orderNo: order.orderNo,
            amount: Number(order.amount),
            paymentUrl: null,
            ...(successToken && { successToken }),
        })
    }

    const amountStr = Number(order.amount).toFixed(2)
    const subject = product.name ?? `订单 ${order.orderNo}`
    const paymentUrl = getPaymentUrlForOrder({
        orderNo: order.orderNo,
        totalAmount: amountStr,
        subject,
        paymentMethod,
    })

    // Non-development: return payment URL (or null if no payment configured)
    return NextResponse.json({
        orderNo: order.orderNo,
        amount: Number(order.amount),
        paymentUrl: paymentUrl ?? null,
    })
}

export const runtime = "nodejs"
