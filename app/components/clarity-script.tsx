"use client"

import Script from "next/script"
import { usePathname } from "next/navigation"
import { configClient } from "@/lib/config-client"

/**
 * Microsoft Clarity 录屏 + 热力图。
 *
 * - 未配置 NEXT_PUBLIC_CLARITY_PROJECT_ID 时不加载。
 * - /admin、/distributor 不加载（与 AnalyticsClient 的排除规则一致）；
 *   这两个后台布局根节点另有 data-clarity-mask 兜底，防止从前台客户端
 *   跳转进来后脚本已在页面上继续录制。
 * - 卡密、人工发货内容、AI 客服对话用 data-clarity-mask="true" 遮掩。
 */
export function ClarityScript() {
  const pathname = usePathname()
  const projectId = configClient.clarityProjectId

  if (!projectId) return null
  if (pathname.startsWith("/admin") || pathname.startsWith("/distributor")) return null

  return (
    <Script id="microsoft-clarity" strategy="afterInteractive">
      {`(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y)})(window,document,"clarity","script",${JSON.stringify(projectId)});`}
    </Script>
  )
}
