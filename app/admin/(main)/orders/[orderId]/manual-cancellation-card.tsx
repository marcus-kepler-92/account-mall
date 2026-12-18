import { Ban } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatCurrency, formatDateTime } from "@/lib/utils"
import {
    ORDER_CANCEL_REASON_BUYER_LABELS,
    ORDER_CANCEL_REASON_LABELS,
    REFUND_METHOD_LABELS,
    type OrderCancelReasonValue,
    type RefundMethodValue,
} from "@/lib/validations/order"

export type AdminOrderCancellation = {
    reason: OrderCancelReasonValue
    refundMethod: RefundMethodValue
    refundAmount: number
    restocked: boolean
    notifyBuyer: boolean
    buyerNote: string | null
    internalNote: string | null
    fromStatus: string
    operatorName: string
    cancelledAt: string
}

const FROM_STATUS_LABELS: Record<string, string> = {
    AWAITING_FULFILLMENT: "待发货",
    PROCESSING: "处理中",
}

/** Read-only audit card for a cancelled MANUAL order (admin order detail). */
export function ManualCancellationCard({
    cancellation: c,
    inventoryTracked,
}: {
    cancellation: AdminOrderCancellation
    inventoryTracked: boolean
}) {
    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                    <Ban className="size-4" />
                    取消记录
                </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
                <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
                    <div>
                        <p className="text-muted-foreground">取消原因</p>
                        <p className="font-medium">{ORDER_CANCEL_REASON_LABELS[c.reason]}</p>
                        <p className="text-xs text-muted-foreground">
                            买家看到：{ORDER_CANCEL_REASON_BUYER_LABELS[c.reason]}
                        </p>
                    </div>
                    <div>
                        <p className="text-muted-foreground">退款</p>
                        <p className="font-medium">
                            {REFUND_METHOD_LABELS[c.refundMethod]}
                            {c.refundMethod !== "NONE" && ` · ${formatCurrency(c.refundAmount)}`}
                        </p>
                    </div>
                    <div>
                        <p className="text-muted-foreground">库存</p>
                        <p>{!inventoryTracked ? "未跟踪库存" : c.restocked ? "已回补 +1" : "未回补"}</p>
                    </div>
                    <div>
                        <p className="text-muted-foreground">操作人</p>
                        <p>{c.operatorName}</p>
                    </div>
                    <div>
                        <p className="text-muted-foreground">取消时间</p>
                        <p>{formatDateTime(c.cancelledAt)}</p>
                    </div>
                    <div>
                        <p className="text-muted-foreground">取消前状态 / 通知</p>
                        <p>
                            {FROM_STATUS_LABELS[c.fromStatus] ?? c.fromStatus} ·{" "}
                            {c.notifyBuyer ? "已邮件通知买家" : "未通知买家"}
                        </p>
                    </div>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-1">
                        <p className="text-muted-foreground">给买家的说明</p>
                        <p className="min-h-10 whitespace-pre-wrap break-words rounded-md bg-muted p-3">
                            {c.buyerNote ?? "—"}
                        </p>
                    </div>
                    <div className="space-y-1">
                        <p className="text-muted-foreground">内部备注（仅后台可见）</p>
                        <p className="min-h-10 whitespace-pre-wrap break-words rounded-md bg-muted p-3">
                            {c.internalNote ?? "—"}
                        </p>
                    </div>
                </div>
            </CardContent>
        </Card>
    )
}
