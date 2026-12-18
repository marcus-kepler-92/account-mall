"use client"

import { useRouter } from "next/navigation"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { toast } from "sonner"
import { Loader2 } from "lucide-react"
import { useInvalidateAdminNotifications } from "@/app/admin/hooks/use-admin-notifications"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Textarea } from "@/components/ui/textarea"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import {
    Form,
    FormControl,
    FormDescription,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from "@/components/ui/form"
import {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { applyFieldErrors } from "@/lib/form-utils"
import { formatCurrency } from "@/lib/utils"
import {
    BUYER_NOTE_MAX,
    INTERNAL_NOTE_MAX,
    NO_RESTOCK_BY_DEFAULT_REASONS,
    ORDER_CANCEL_REASONS,
    ORDER_CANCEL_REASON_LABELS,
    cancelManualOrderSchema,
    type CancelManualOrderInput,
} from "@/lib/validations/order"

export type ManualOrderCancelTarget = {
    id: string
    orderNo: string
    amount: number
    /** Product tracks variant stock — only then is "回补库存" meaningful. */
    inventoryTracked: boolean
}

type Props = {
    order: ManualOrderCancelTarget
    /** z-pay refund API configured (server-side isZpayConfigured()). */
    onlineRefundAvailable: boolean
    open: boolean
    onOpenChange: (open: boolean) => void
}

const DEFAULT_VALUES: CancelManualOrderInput = {
    reason: "OUT_OF_STOCK",
    buyerNote: "",
    internalNote: "",
    // Default reason is OUT_OF_STOCK → restock off (see NO_RESTOCK_BY_DEFAULT_REASONS).
    restock: false,
    notifyBuyer: true,
}

/**
 * Cancel a paid-but-unfulfilled MANUAL order: reason + buyer note + internal
 * note + restock / notify toggles, all in one confirm step. Paid orders are
 * always refunded through the payment provider (原路退款) — the order is only
 * cancelled once the refund succeeds; zero-amount orders need no refund.
 * Used by the order detail panel, the fulfillment center and the orders list.
 *
 * Destructive → AlertDialog (state-controlled). The submit button is a plain
 * Button rather than AlertDialogAction so validation errors keep it open.
 */
export function ManualOrderCancelDialog({ order, onlineRefundAvailable, open, onOpenChange }: Props) {
    return (
        <AlertDialog open={open} onOpenChange={onOpenChange}>
            <AlertDialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
                {/* Content unmounts on close, so every open starts from fresh defaults. */}
                <CancelForm
                    order={order}
                    onlineRefundAvailable={onlineRefundAvailable}
                    onDone={() => onOpenChange(false)}
                />
            </AlertDialogContent>
        </AlertDialog>
    )
}

function CancelForm({
    order,
    onlineRefundAvailable,
    onDone,
}: {
    order: ManualOrderCancelTarget
    onlineRefundAvailable: boolean
    onDone: () => void
}) {
    const router = useRouter()
    const invalidateNotifications = useInvalidateAdminNotifications()
    const isFree = !(order.amount > 0)
    // Paid orders can only be cancelled by refunding online; without a configured
    // provider there is no way to return the money, so the action is blocked.
    const blocked = !isFree && !onlineRefundAvailable

    const form = useForm<CancelManualOrderInput>({
        resolver: zodResolver(cancelManualOrderSchema),
        defaultValues: DEFAULT_VALUES,
    })
    const { isSubmitting } = form.formState

    const reason = useWatch({ control: form.control, name: "reason" })
    const buyerNoteLen = useWatch({ control: form.control, name: "buyerNote" }).length
    const internalNoteLen = useWatch({ control: form.control, name: "internalNote" }).length

    const onSubmit = async (values: CancelManualOrderInput) => {
        const res = await fetch(`/api/admin/orders/${order.id}/cancel`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(values),
        }).catch(() => null)
        if (!res) {
            toast.error("网络错误，请稍后重试")
            return
        }
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
            applyFieldErrors(data, form.setError)
            // Refund failures can carry reconciliation instructions (money already
            // returned but order not updated) — keep the toast up long enough to read.
            toast.error(data?.error ?? "取消失败", { duration: 10000 })
            return
        }
        toast.success(isFree ? "订单已取消" : "订单已取消，款项已原路退回")
        onDone()
        router.refresh()
        invalidateNotifications()
    }

    return (
        <>
            <AlertDialogHeader>
                <AlertDialogTitle>取消订单 · {order.orderNo}</AlertDialogTitle>
                <AlertDialogDescription>
                    取消后订单不可恢复，也不能再发货。
                    {isFree
                        ? "该订单金额为 0，无需退款。"
                        : `将通过支付渠道原路退回 ${formatCurrency(order.amount)}，退款成功后订单才会取消；退款失败则订单保持不变。`}
                </AlertDialogDescription>
            </AlertDialogHeader>

            {blocked && (
                <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
                    未配置在线退款渠道（z-pay），无法原路退款，因此不能取消已付款订单。
                </div>
            )}

            <Form {...form}>
                <form id="manual-order-cancel-form" onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                    <FormField
                        control={form.control}
                        name="reason"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel>取消原因</FormLabel>
                                <Select
                                    value={field.value}
                                    onValueChange={(v) => {
                                        field.onChange(v)
                                        form.setValue(
                                            "restock",
                                            order.inventoryTracked &&
                                                !NO_RESTOCK_BY_DEFAULT_REASONS.includes(v as CancelManualOrderInput["reason"]),
                                        )
                                    }}
                                >
                                    <FormControl>
                                        <SelectTrigger className="w-full">
                                            <SelectValue placeholder="选择原因" />
                                        </SelectTrigger>
                                    </FormControl>
                                    <SelectContent>
                                        {ORDER_CANCEL_REASONS.map((r) => (
                                            <SelectItem key={r} value={r}>
                                                {ORDER_CANCEL_REASON_LABELS[r]}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <FormMessage />
                            </FormItem>
                        )}
                    />

                    <FormField
                        control={form.control}
                        name="buyerNote"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel>给买家的说明（选填）</FormLabel>
                                <FormControl>
                                    <Textarea
                                        {...field}
                                        rows={3}
                                        maxLength={BUYER_NOTE_MAX}
                                        placeholder="例如：该档位暂时缺货，预计下周补货，欢迎届时再来"
                                    />
                                </FormControl>
                                <FormDescription>
                                    买家在订单页和邮件中可见 · {buyerNoteLen} / {BUYER_NOTE_MAX}
                                </FormDescription>
                                <FormMessage />
                            </FormItem>
                        )}
                    />

                    <FormField
                        control={form.control}
                        name="internalNote"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel>内部备注{reason === "OTHER" ? "" : "（选填）"}</FormLabel>
                                <FormControl>
                                    <Textarea
                                        {...field}
                                        rows={3}
                                        maxLength={INTERNAL_NOTE_MAX}
                                        placeholder="仅后台可见，例如处理经过、与买家沟通记录"
                                    />
                                </FormControl>
                                <FormDescription>
                                    仅后台可见 · {internalNoteLen} / {INTERNAL_NOTE_MAX}
                                </FormDescription>
                                <FormMessage />
                            </FormItem>
                        )}
                    />

                    <div className="space-y-3 rounded-md border p-3">
                        {order.inventoryTracked && (
                            <FormField
                                control={form.control}
                                name="restock"
                                render={({ field }) => (
                                    <FormItem className="flex items-start gap-2 space-y-0">
                                        <FormControl>
                                            <Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
                                        </FormControl>
                                        <div className="space-y-0.5 leading-none">
                                            <FormLabel className="font-normal">回补库存（SKU 库存 +1）</FormLabel>
                                            <FormDescription className="text-xs">
                                                缺货或无法发货时不建议回补，否则会继续卖出
                                            </FormDescription>
                                        </div>
                                    </FormItem>
                                )}
                            />
                        )}
                        <FormField
                            control={form.control}
                            name="notifyBuyer"
                            render={({ field }) => (
                                <FormItem className="flex items-start gap-2 space-y-0">
                                    <FormControl>
                                        <Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
                                    </FormControl>
                                    <div className="space-y-0.5 leading-none">
                                        <FormLabel className="font-normal">邮件通知买家</FormLabel>
                                        <FormDescription className="text-xs">
                                            发送取消原因、说明与退款去向；受站点邮件总开关控制
                                        </FormDescription>
                                    </div>
                                </FormItem>
                            )}
                        />
                    </div>
                </form>
            </Form>

            <AlertDialogFooter>
                <AlertDialogCancel disabled={isSubmitting}>返回</AlertDialogCancel>
                <Button type="submit" form="manual-order-cancel-form" variant="destructive" disabled={isSubmitting || blocked}>
                    {isSubmitting && <Loader2 className="size-4 animate-spin" />}
                    {isFree ? "确认取消订单" : "退款并取消订单"}
                </Button>
            </AlertDialogFooter>
        </>
    )
}
