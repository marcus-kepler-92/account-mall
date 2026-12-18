"use client"

import { useState, useEffect, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Loader2, Package, CreditCard, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { formatDateTime, formatDateTimeShort } from "@/lib/utils"
import { type AutoFetchCardPayload, isAutoFetchCard, toCardContentJson } from "@/lib/auto-fetch-card"
import { resolveCardFields } from "@/lib/card-format"
import { OrderCardDisplay, type CardDisplayItem } from "@/app/components/order-detail/card-display"
import { OrderAutoFetchTroubleshoot } from "@/app/components/order-detail/auto-fetch-troubleshoot"
import { useCountdown, formatCountdown } from "@/app/components/order-detail/use-countdown"
import { ManualStatusTimeline } from "@/app/orders/[orderNo]/manual-status-timeline"
import { ManualDunButton } from "@/app/orders/[orderNo]/manual-dun-button"
import { ManualCancelledNotice } from "@/app/orders/[orderNo]/manual-cancelled-notice"
import { useManualDetailPoll } from "./use-manual-detail-poll"
import type { OrderResult } from "./types"

async function fetchApi(endpoint: string, body: Record<string, string>) {
    const { fetchWithTimeout } = await import("@/lib/fetch-with-timeout")
    const res = await fetchWithTimeout(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        timeoutMs: 15_000,
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false as const, error: data?.error ?? "", raw: data }
    return { ok: true as const, data }
}

type Props = {
    result: OrderResult
    getPassword: () => string
}

export function OrderDetailContent({ result: initialResult, getPassword }: Props) {
    const [result, setResult] = useState<OrderResult>(initialResult)
    const [continuePaymentLoading, setContinuePaymentLoading] = useState(false)
    const [checkingPayment, setCheckingPayment] = useState(false)

    useEffect(() => {
        setResult(initialResult)
    }, [initialResult.orderNo, initialResult])

    const handleCheckPayment = useCallback(async () => {
        const password = getPassword()
        if (!result.isPending || !password) return
        setCheckingPayment(true)
        try {
            const res = await fetchApi("/api/orders/check-payment", {
                orderNo: result.orderNo,
                password: password.trim(),
            })
            if (!res.ok) { toast.error(res.error || "查询失败，请稍后重试"); return }
            const status = res.data.status as string
            if (status === "COMPLETED") {
                toast.success("支付已确认，正在加载卡密…")
                const lookupRes = await fetchApi("/api/orders/lookup", {
                    orderNo: result.orderNo,
                    password: password.trim(),
                })
                if (lookupRes.ok) setResult(lookupRes.data as OrderResult)
            } else if (status === "CLOSED") {
                toast.error("订单已关闭")
            } else {
                toast("尚未查询到支付，请稍后再试")
            }
        } catch { toast.error("网络错误，请稍后重试") }
        finally { setCheckingPayment(false) }
    }, [result, getPassword])

    const handleContinuePayment = useCallback(async () => {
        const password = getPassword()
        if (!result.isPending || !result.canPay || !password) return
        setContinuePaymentLoading(true)
        try {
            const res = await fetchApi("/api/orders/get-payment-url", {
                orderNo: result.orderNo,
                password: password.trim(),
            })
            if (!res.ok) { toast.error(res.error || "无法继续支付"); return }
            if (res.data.paymentUrl) { window.location.href = res.data.paymentUrl as string; return }
            toast.error("获取支付链接失败")
        } catch { toast.error("网络错误，请稍后重试") }
        finally { setContinuePaymentLoading(false) }
    }, [result, getPassword])

    const remainingMs = useCountdown(result.contentExpiresAt ?? null)
    const isContentExpired = !!result.contentExpiresAt && remainingMs !== null && remainingMs <= 0

    const templates = result.cardTemplates ?? []
    const displayCards: CardDisplayItem[] = result.cards.map((card) => {
        if (isAutoFetchCard(card)) return { type: "autoFetch", payload: card }
        return resolveCardFields(card.content, templates)
    })

    const isManual = result.productType === "MANUAL"
    const isProcessing =
        result.status === "AWAITING_FULFILLMENT" || result.status === "PROCESSING"

    // Background poller: keep MANUAL processing orders fresh so buyer
    // sees fulfillment content (cards/content) the moment admin ships,
    // without manual refresh. Gracefully no-ops when password is
    // unavailable (rare deep-link scenario). 60s cadence, 30min cap,
    // visibility-aware — all enforced by the hook itself.
    const detailGetPassword = useCallback(
        () => getPassword() || null,
        [getPassword],
    )
    const { refreshed, phase: pollPhase } = useManualDetailPoll({
        orderNo: result.orderNo,
        getPassword: detailGetPassword,
        enabled: isManual && isProcessing,
    })
    useEffect(() => {
        // Swap in any fresh detail so the timeline + body follow real
        // state. Polling auto-stops on COMPLETED/CLOSED/REFUNDED inside the hook,
        // so we won't bounce back to an intermediate state after fulfill.
        // Guard against redundant setState by comparing status — refetch
        // creates a new object reference every cycle.
        if (!refreshed) return
        setResult((prev) =>
            prev.status === refreshed.status && pollPhase !== "fulfilled"
                ? prev
                : refreshed,
        )
    }, [refreshed, pollPhase])

    const hasPasswordForPoll = !!getPassword()

    return (
        <div className="space-y-4">
            {/* 基本信息 */}
            <div className="grid gap-2 rounded-lg border bg-muted/50 p-3 text-sm">
                <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">商品名称</span>
                    <span className="font-medium">{result.productName}</span>
                </div>
                <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">创建时间</span>
                    <span>{formatDateTime(result.createdAt)}</span>
                </div>
                {isManual && result.variantName && (
                    <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">规格</span>
                        <span className="font-medium">{result.variantName}</span>
                    </div>
                )}
                {!result.isPending && !isManual && result.cards.length > 0 && (
                    <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">卡密数量</span>
                        <span className="font-medium">{result.cards.length} 条</span>
                    </div>
                )}
                {!result.isPending && result.isAutoFetch && result.status === "COMPLETED" && result.contentExpiresAt && (
                    <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">可用时间</span>
                        {isContentExpired ? (
                            <span className="text-xs font-medium text-destructive">已过期</span>
                        ) : (
                            <span className="font-mono font-medium tabular-nums text-sm">
                                {remainingMs !== null ? formatCountdown(remainingMs) : "—"}
                            </span>
                        )}
                    </div>
                )}
            </div>

            {/* 待支付 — 可继续付款 */}
            {result.isPending && result.canPay && (
                <div className="rounded-lg border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900 dark:border-orange-800 dark:bg-orange-950 dark:text-orange-200 space-y-2">
                    <p className="font-medium">订单待支付</p>
                    <p className="text-xs">该订单尚未完成支付，完成支付后即可查看账号内容。</p>
                    {result.expiresAt && (
                        <p className="text-xs">
                            请在 {formatDateTimeShort(result.expiresAt)} 前完成支付。
                        </p>
                    )}
                    <Button className="w-full gap-2" onClick={handleContinuePayment} disabled={continuePaymentLoading || checkingPayment}>
                        {continuePaymentLoading
                            ? <><Loader2 className="size-4 animate-spin" />跳转中...</>
                            : <><CreditCard className="size-4" />继续支付</>}
                    </Button>
                    <Button variant="outline" className="w-full gap-2" onClick={handleCheckPayment} disabled={checkingPayment || continuePaymentLoading}>
                        {checkingPayment
                            ? <><Loader2 className="size-4 animate-spin" />查询中...</>
                            : "我已付款"}
                    </Button>
                </div>
            )}

            {/* 待支付 — 已超时 */}
            {result.isPending && !result.canPay && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
                    <p className="font-medium mb-1">订单已超时</p>
                    <p className="text-xs">支付时间已过，无法继续支付，请重新下单。</p>
                </div>
            )}

            {/* MANUAL 卖家取消 — 原因 / 说明 / 退款去向，替代通用的「已关闭」「已退款」提示 */}
            {!result.isPending && result.cancellation && (
                <ManualCancelledNotice cancellation={result.cancellation} />
            )}

            {/* 已关闭 */}
            {!result.isPending && !result.cancellation && result.status === "CLOSED" && result.cards.length === 0 && !result.fulfillment && (
                <div className="rounded-lg border border-muted bg-muted/50 p-3 text-sm text-muted-foreground">
                    <p className="font-medium mb-0.5">订单已关闭</p>
                    <p className="text-xs">该订单已关闭，无账号内容。</p>
                </div>
            )}

            {/* 已退款 — 款项已原路退回；卡密内容保留可见 */}
            {!result.isPending && !result.cancellation && result.status === "REFUNDED" && (
                <div className="rounded-lg border border-muted bg-muted/50 p-3 text-sm text-muted-foreground">
                    <p className="font-medium mb-0.5">订单已退款</p>
                    <p className="text-xs">该订单已退款，款项将原路退回。如有疑问请联系客服。</p>
                </div>
            )}

            {/* MANUAL: 等待发货 / 卖家处理中 — 5-state timeline + ETA + dun button (Task 20) */}
            {!result.isPending && isManual && isProcessing && (
                <div className="rounded-lg border border-border/60 bg-muted/40 p-4 text-sm space-y-3">
                    <div className="space-y-1">
                        <p className="font-medium">
                            {result.status === "AWAITING_FULFILLMENT" ? "订单待发货" : "卖家处理中"}
                        </p>
                        <p className="text-xs text-foreground/70">
                            {result.status === "AWAITING_FULFILLMENT"
                                ? "已收款，等待卖家发货。"
                                : "卖家正在为您处理订单，发货后将自动显示账号内容。"}
                        </p>
                    </div>
                    <ManualStatusTimeline current={result.status} etaText={result.etaText} />
                    {hasPasswordForPoll && pollPhase === "polling" && (
                        <p className="text-xs text-muted-foreground">
                            正在等待发货，自动检测中…
                        </p>
                    )}
                    {hasPasswordForPoll && pollPhase === "stopped_timeout" && (
                        <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-muted-foreground">
                                长时间未发货，自动检测已暂停
                            </span>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 gap-1 px-2"
                                onClick={() => window.location.reload()}
                            >
                                <RefreshCw className="size-3" />
                                刷新
                            </Button>
                        </div>
                    )}
                    {!hasPasswordForPoll && (
                        <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-muted-foreground">
                                请手动刷新以获取最新状态
                            </span>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 gap-1 px-2"
                                onClick={() => window.location.reload()}
                            >
                                <RefreshCw className="size-3" />
                                刷新
                            </Button>
                        </div>
                    )}
                    {result.id && result.email && (
                        <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
                            <span className="text-xs text-muted-foreground">
                                {result.dunCount && result.dunCount > 0
                                    ? `已催 ${result.dunCount} 次`
                                    : "若超出预计时间未发货，可点击催发货"}
                            </span>
                            <ManualDunButton
                                orderId={result.id}
                                orderNo={result.orderNo}
                                email={result.email}
                                password={getPassword()}
                                initialCooldownSeconds={result.initialCooldownSeconds ?? 0}
                                minAgeSeconds={result.dunMinAgeSeconds ?? 0}
                                orderAgeSeconds={result.orderAgeSeconds ?? 0}
                            />
                        </div>
                    )}
                </div>
            )}

            {/* MANUAL: 已发货内容（fulfillment.content） */}
            {!result.isPending && isManual && result.fulfillment && (
                <div className="space-y-2">
                    <h3 className="text-sm font-semibold">账号内容</h3>
                    <pre className="whitespace-pre-wrap break-words rounded-md border bg-muted p-4 text-sm" data-clarity-mask="true">
                        {result.fulfillment.content}
                    </pre>
                </div>
            )}

            {/* 完成但无卡密（非 MANUAL 处理中 / 非 MANUAL 已发货） */}
            {!result.isPending && !isProcessing && !isManual && result.status !== "CLOSED" && result.cards.length === 0 && (
                <div className="rounded-lg border border-muted bg-muted/50 p-4 text-center">
                    <Package className="size-8 mx-auto mb-2 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">暂无账号内容</p>
                </div>
            )}

            {/* 账号列表（NORMAL / AUTO_FETCH） */}
            {!result.isPending && !isManual && result.cards.length > 0 && (
                <div className="space-y-2">
                    <h3 className="text-sm font-semibold">账号内容</h3>
                    <OrderCardDisplay cards={displayCards} />
                </div>
            )}

            {/* AUTO_FETCH：刷新密码 + 换号 */}
            {!result.isPending && result.isAutoFetch && result.status === "COMPLETED" && !isContentExpired && result.successToken && (
                <OrderAutoFetchTroubleshoot
                    orderNo={result.orderNo}
                    expiresAt={result.contentExpiresAt ?? null}
                    token={result.successToken}
                    remainingSwitches={result.remainingSwitches ?? 0}
                    onRefreshed={(payload: AutoFetchCardPayload) => {
                        setResult((prev) => ({
                            ...prev,
                            cards: [{ content: toCardContentJson(payload), ...payload }],
                        }))
                    }}
                    onSwitched={(payload: AutoFetchCardPayload) => {
                        setResult((prev) => ({
                            ...prev,
                            cards: [{ content: toCardContentJson(payload), ...payload }],
                            canSwitch: (prev.remainingSwitches ?? 1) - 1 > 0,
                            remainingSwitches: Math.max(0, (prev.remainingSwitches ?? 1) - 1),
                        }))
                    }}
                />
            )}

            {/* 温馨提示 */}
            {!result.isPending && (result.cards.length > 0 || (isManual && result.fulfillment)) && (
                <div className="rounded-lg border border-border/60 bg-muted/40 p-3 text-xs text-foreground/80">
                    <p className="font-medium mb-1 text-foreground">温馨提示：</p>
                    <ul className="list-disc list-inside space-y-0.5">
                        <li>请妥善保管订单号和查询密码</li>
                        <li>账号内容请及时保存，避免丢失</li>
                        <li>如有问题，请联系客服</li>
                    </ul>
                </div>
            )}
        </div>
    )
}
