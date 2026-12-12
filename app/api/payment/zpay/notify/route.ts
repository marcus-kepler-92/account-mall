import { NextRequest, NextResponse } from "next/server"
import { processZpayNotifyAndComplete } from "@/lib/zpay-notify-complete"

/**
 * /api/payment/zpay/notify
 * Zpay (z-pay) async notify. Verify sign, match order and amount, idempotent complete.
 * Returns plain text "success" or "failure".
 *
 * Zpay (epay protocol) delivers the async notify as a GET with the params in
 * the query string — production logs showed every notify hitting 405 while
 * only POST was exported. POST is kept for gateways/tests that send a form body.
 */
const TEXT = { "Content-Type": "text/plain" }

async function parseFormBody(request: NextRequest): Promise<Record<string, unknown>> {
    const contentType = request.headers.get("content-type") ?? ""
    if (contentType.includes("application/x-www-form-urlencoded")) {
        const text = await request.text()
        return Object.fromEntries(new URLSearchParams(text).entries())
    }
    const formData = await request.formData()
    return Object.fromEntries(
        Array.from(formData.entries()).map(([k, v]) => [k, typeof v === "string" ? v : ""]),
    )
}

async function handleNotify(postData: Record<string, unknown>, method: string): Promise<NextResponse> {
    let result: { ok: boolean }
    try {
        result = await processZpayNotifyAndComplete(postData)
    } catch (err) {
        console.error(
            "[zpay/notify] method=%s orderNo=%s error=%s",
            method,
            postData.out_trade_no,
            err instanceof Error ? err.message : String(err),
        )
        return new NextResponse("failure", { status: 500, headers: TEXT })
    }

    if (!result.ok) {
        return new NextResponse("failure", { status: 400, headers: TEXT })
    }
    return new NextResponse("success", { headers: TEXT })
}

export async function GET(request: NextRequest) {
    const postData = Object.fromEntries(request.nextUrl.searchParams.entries())
    return handleNotify(postData, "GET")
}

export async function POST(request: NextRequest) {
    let postData: Record<string, unknown>
    try {
        postData = await parseFormBody(request)
    } catch {
        console.warn("[zpay/notify] method=POST reason=unparseable_body")
        return new NextResponse("failure", { status: 400, headers: TEXT })
    }
    return handleNotify(postData, "POST")
}

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
