"use client"

import { track } from "@vercel/analytics"

type Events = {
  payment_initiated: {
    productName: string
    amount: number
    paymentMethod: string
  }
  order_completed: {
    orderId: string
    productName: string
    amount: number
    isFree: boolean
  }
}

type ClarityFn = (command: string, ...args: string[]) => void

declare global {
  interface Window {
    /** Microsoft Clarity，由 app/components/clarity-script.tsx 注入；未配置或后台页面时不存在 */
    clarity?: ClarityFn
  }
}

/**
 * 每个事件同步给 Clarity 的标签（clarity("set")）。只放便于筛选录屏的维度，
 * 不放订单号、金额等可关联到具体订单的值。
 */
const clarityTags: { [K in keyof Events]: (p: Events[K]) => Record<string, string> } = {
  payment_initiated: (p) => ({ product: p.productName, payment_method: p.paymentMethod }),
  order_completed: (p) => ({ product: p.productName, order_free: String(p.isFree) }),
}

function sendToClarity<K extends keyof Events>(event: K, properties: Events[K]): void {
  const clarity = typeof window === "undefined" ? undefined : window.clarity
  if (!clarity) return
  try {
    for (const [key, value] of Object.entries(clarityTags[event](properties))) {
      if (value) clarity("set", key, value)
    }
    clarity("event", event)
    // 流量大时 Clarity 会抽样丢弃录屏；有转化意义的会话强制保留
    clarity("upgrade", event)
  } catch {
    // 统计失败不能影响下单流程
  }
}

export function trackEvent<K extends keyof Events>(
  event: K,
  properties: Events[K],
): void {
  track(event, properties)
  sendToClarity(event, properties)
}
