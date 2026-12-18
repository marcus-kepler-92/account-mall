import { XCircle } from "lucide-react"
import { formatCurrency, formatDateTime } from "@/lib/utils"
import type { BuyerOrderCancellation } from "@/lib/order-cancellation-display"

function refundText(c: BuyerOrderCancellation): string | null {
    if (c.refundMethod === "ONLINE") {
        return `${formatCurrency(c.refundAmount)} 已原路退回，到账时间以支付渠道为准（通常 1–3 个工作日）。`
    }
    return null
}

/**
 * Buyer-facing "订单已取消" card for MANUAL orders the seller cancelled.
 * Shared by the order lookup sheet and the payment success page.
 */
export function ManualCancelledNotice({ cancellation }: { cancellation: BuyerOrderCancellation }) {
    const refund = refundText(cancellation)
    return (
        <div className="space-y-2 rounded-lg border border-muted bg-muted/50 p-3 text-sm">
            <p className="flex items-center gap-1.5 font-medium">
                <XCircle className="size-4 text-muted-foreground" />
                订单已取消
            </p>
            <p className="text-xs text-foreground/80">原因：{cancellation.reasonLabel}</p>
            {cancellation.buyerNote && (
                <p className="whitespace-pre-wrap break-words rounded-md bg-background p-2 text-xs text-foreground/80">
                    {cancellation.buyerNote}
                </p>
            )}
            {refund && <p className="text-xs text-foreground/80">{refund}</p>}
            <p className="text-xs text-muted-foreground">
                取消时间 {formatDateTime(cancellation.cancelledAt)} · 如有疑问请联系客服
            </p>
        </div>
    )
}
