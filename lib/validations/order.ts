import * as z from "zod"

// --- API schemas (orders API routes) ---

export const orderStatusSchema = z.enum([
    "PENDING",
    "AWAITING_FULFILLMENT",
    "PROCESSING",
    "COMPLETED",
    "CLOSED",
    "REFUNDED",
])

export const paymentMethodSchema = z.enum(["alipay", "wxpay", "qqpay"])
export type PaymentMethod = z.infer<typeof paymentMethodSchema>

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
    alipay: "支付宝",
    wxpay: "微信支付",
    qqpay: "QQ 钱包",
}

export const publicOrderLookupSchema = z.object({
    orderNo: z.string().min(1),
    password: z.string().min(6),
})

export const publicOrderLookupByEmailSchema = z.object({
    email: z.string().min(1).pipe(z.email()),
    // Pagination over the email's order list. Defaults: page=1, pageSize=10.
    // pageSize is clamped to [1, 50] in the handler.
    page: z.coerce.number().int().min(1).optional(),
    pageSize: z.coerce.number().int().min(1).max(50).optional(),
})

export const updateOrderStatusSchema = z.object({
    status: orderStatusSchema,
})

// PATCH /api/admin/orders/[orderId]/cost — admin edits an order's total cost
// snapshot (costTotalSnapshot). Used to backfill/correct cost on COMPLETED orders
// so profit reporting is accurate.
export const editOrderCostSchema = z.object({
    costTotal: z.number().min(0, "成本不能为负"),
})

export type EditOrderCostInput = z.infer<typeof editOrderCostSchema>

export const createOrderSchema = z.object({
    productId: z.string().min(1),
    email: z.string().min(1).pipe(z.email()),
    orderPassword: z.string().min(6),
    quantity: z.number().int().min(1),
    paymentMethod: paymentMethodSchema.optional().default("alipay"),
    turnstileToken: z.string().optional(),
    promoCode: z.string().max(64).optional(),
    exitDiscountToken: z.string().optional(),
    cs: z.string().optional(),
    fingerprintHash: z.string().max(128).optional(),
    /// MANUAL products only: the selected ProductVariant id.
    /// Required when product.productType === "MANUAL"; validated against
    /// variant.productId / isActive / stockQuantity in the handler.
    variantId: z.cuid().optional(),
})

/**
 * Schema for POST /api/orders/batch (batch close/delete).
 * - CLOSE: only PENDING orders can be closed
 * - DELETE: only CLOSED orders can be deleted (optional, for cleanup)
 */
export const batchOrderActionSchema = z.object({
    action: z.enum(["CLOSE", "DELETE"]),
    orderIds: z
        .array(z.string().min(1))
        .min(1, "At least one order ID is required")
        .max(100, "Maximum 100 orders per batch operation"),
})

export type BatchOrderActionInput = z.infer<typeof batchOrderActionSchema>

export const orderListQuerySchema = z.object({
    page: z.coerce.number().int().min(1).optional().default(1),
    pageSize: z.coerce.number().int().min(1).max(100).optional().default(20),
    // Reuse orderStatusSchema so all OrderStatus values stay in sync; "ALL" is a UI sentinel
    // (no status filter applied). Handler maps `status === "ALL"` to "no where clause".
    status: orderStatusSchema.or(z.literal("ALL")).optional(),
    email: z.string().optional(),
    orderNo: z.string().optional(),
    productId: z.string().optional(),
    dateFrom: z.string().optional(),
    dateTo: z.string().optional(),
})

// --- Form schema (product-order-form client) ---

export function createOrderFormSchema(maxQuantity: number) {
    return z.object({
        email: z.string().min(1, "请输入邮箱").pipe(z.email({ error: "请输入有效的邮箱地址" })),
        orderPassword: z.string().min(6, "订单密码至少 6 位"),
        quantity: z.number().int().min(1, "数量至少为 1").max(maxQuantity, `数量不能超过 ${maxQuantity}`),
        paymentMethod: paymentMethodSchema,
        fingerprintHash: z.string().min(1),
    })
}

export type OrderFormSchema = z.infer<ReturnType<typeof createOrderFormSchema>>

// --- Manual order cancellation (POST /api/admin/orders/[orderId]/cancel) ---
// Shared by the admin cancel dialog (react-hook-form) and the API route.
// Kept as string-literal enums (not @prisma/client imports) so this file stays
// safe to import from "use client" components.

export const ORDER_CANCEL_REASONS = [
    "OUT_OF_STOCK",
    "CANNOT_FULFILL",
    "BUYER_REQUEST",
    "PRICE_ERROR",
    "RISK_CONTROL",
    "OTHER",
] as const
export type OrderCancelReasonValue = (typeof ORDER_CANCEL_REASONS)[number]

/**
 * ONLINE = refunded through the payment provider; NONE = zero-amount order.
 * Not part of the cancel input: paid orders are always refunded online, so the
 * server derives this from the order amount.
 */
export const REFUND_METHODS = ["ONLINE", "NONE"] as const
export type RefundMethodValue = (typeof REFUND_METHODS)[number]

/** Admin-facing labels (cancel dialog, order detail). */
export const ORDER_CANCEL_REASON_LABELS: Record<OrderCancelReasonValue, string> = {
    OUT_OF_STOCK: "缺货",
    CANNOT_FULFILL: "无法发货",
    BUYER_REQUEST: "买家申请取消",
    PRICE_ERROR: "价格 / 商品信息错误",
    RISK_CONTROL: "风控拦截",
    OTHER: "其他",
}

/**
 * Buyer-facing wording. Deliberately softer than the admin labels — e.g. we
 * never tell a buyer their order was flagged by "风控".
 */
export const ORDER_CANCEL_REASON_BUYER_LABELS: Record<OrderCancelReasonValue, string> = {
    OUT_OF_STOCK: "商品暂时缺货",
    CANNOT_FULFILL: "卖家暂时无法发货",
    BUYER_REQUEST: "应你的要求取消",
    PRICE_ERROR: "商品信息或价格有误",
    RISK_CONTROL: "订单未通过安全审核",
    OTHER: "其他原因",
}

export const REFUND_METHOD_LABELS: Record<RefundMethodValue, string> = {
    ONLINE: "原路退款",
    NONE: "无需退款",
}

/** Reasons where putting the unit back on sale makes no sense, so restock defaults to off. */
export const NO_RESTOCK_BY_DEFAULT_REASONS: ReadonlyArray<OrderCancelReasonValue> = [
    "OUT_OF_STOCK",
    "CANNOT_FULFILL",
]

export const BUYER_NOTE_MAX = 500
export const INTERNAL_NOTE_MAX = 2000

export const cancelManualOrderSchema = z
    .object({
        reason: z.enum(ORDER_CANCEL_REASONS, { message: "请选择取消原因" }),
        buyerNote: z
            .string()
            .trim()
            .max(BUYER_NOTE_MAX, `给买家的说明最多 ${BUYER_NOTE_MAX} 字`),
        internalNote: z
            .string()
            .trim()
            .max(INTERNAL_NOTE_MAX, `内部备注最多 ${INTERNAL_NOTE_MAX} 字`),
        restock: z.boolean(),
        notifyBuyer: z.boolean(),
    })
    .superRefine((v, ctx) => {
        if (v.reason === "OTHER" && v.internalNote.length === 0) {
            ctx.addIssue({
                code: "custom",
                path: ["internalNote"],
                message: "原因选择「其他」时请填写内部备注",
            })
        }
    })

export type CancelManualOrderInput = z.infer<typeof cancelManualOrderSchema>
