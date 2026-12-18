import {
    ORDER_CANCEL_REASON_BUYER_LABELS,
    type OrderCancelReasonValue,
    type RefundMethodValue,
} from "@/lib/validations/order"

/**
 * Buyer-facing view of an OrderCancellation. Built server-side (lookup API,
 * success page) and rendered by ManualCancelledNotice. Deliberately excludes
 * internalNote, operator and the raw reason enum.
 */
export type BuyerOrderCancellation = {
    reasonLabel: string
    buyerNote: string | null
    refundMethod: RefundMethodValue
    refundAmount: number
    cancelledAt: string
}

type CancellationRow = {
    reason: OrderCancelReasonValue
    buyerNote: string | null
    refundMethod: RefundMethodValue
    refundAmount: { toString(): string } | number
    cancelledAt: Date
}

export function toBuyerCancellation(row: CancellationRow | null | undefined): BuyerOrderCancellation | null {
    if (!row) return null
    return {
        reasonLabel: ORDER_CANCEL_REASON_BUYER_LABELS[row.reason],
        buyerNote: row.buyerNote,
        refundMethod: row.refundMethod,
        refundAmount: Number(row.refundAmount.toString()),
        cancelledAt: row.cancelledAt.toISOString(),
    }
}
