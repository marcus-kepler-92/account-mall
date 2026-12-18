import { OrderCancelled } from "@/app/emails/order-cancelled";
import { sendMail } from "@/lib/email";
import { prisma } from "@/lib/prisma";
import { config } from "@/lib/config";
import { formatCurrency } from "@/lib/utils";
import { ORDER_CANCEL_REASON_BUYER_LABELS } from "@/lib/validations/order";
import { render } from "@react-email/render";
import React from "react";

/**
 * Email the buyer that their MANUAL order was cancelled (and how they get their
 * money back). Call fire-and-forget AFTER the cancel transaction commits.
 *
 * No-ops unless: the order has a cancellation record, the admin ticked
 * "邮件通知买家" (cancellation.notifyBuyer), and the global order email switch
 * (ORDER_COMPLETION_EMAIL_ENABLED) is on. Unlike the completion email this is
 * NOT gated by product.emailOnFulfill — a paid order being cancelled is
 * something the buyer must hear about.
 */
export async function sendOrderCancelledEmail(orderId: string): Promise<void> {
    if (!config.orderCompletionEmailEnabled) return;

    const order = await prisma.order.findUnique({
        where: { id: orderId },
        include: {
            product: { select: { name: true } },
            cancellation: {
                select: { reason: true, buyerNote: true, refundMethod: true, refundAmount: true, notifyBuyer: true },
            },
        },
    });
    if (!order?.cancellation || !order.cancellation.notifyBuyer) return;
    if (!order.email) return;

    const c = order.cancellation;
    const lookupUrl = `${config.siteUrl}/orders/lookup?mode=orderNo&orderNo=${encodeURIComponent(order.orderNo)}`;

    const html = await render(
        React.createElement(OrderCancelled, {
            orderNo: order.orderNo,
            productName: order.productNameSnapshot ?? order.product.name,
            variantName: order.variantNameSnapshot,
            reasonLabel: ORDER_CANCEL_REASON_BUYER_LABELS[c.reason],
            buyerNote: c.buyerNote,
            refundMethod: c.refundMethod,
            refundAmountText: formatCurrency(Number(c.refundAmount)),
            lookupUrl,
            brandName: config.siteName,
        }),
    );

    const result = await sendMail({
        to: order.email,
        subject: `[${config.siteName}] 订单已取消：${order.orderNo}`,
        html,
    });

    if (!result.success) {
        console.error("[order-cancelled-email] Send failed", {
            orderId,
            orderNo: order.orderNo,
            error: result.error,
        });
    }
}
