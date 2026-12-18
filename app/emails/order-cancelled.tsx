import * as React from "react";
import { Body, Button, Container, Head, Heading, Hr, Html, Preview, Section, Text } from "@react-email/components";
import {
    button,
    container,
    divider,
    footer,
    heading,
    headerBrand,
    main,
    text,
    textMuted,
} from "./theme";

export interface OrderCancelledProps {
    orderNo: string;
    productName: string;
    variantName?: string | null;
    /** Buyer-facing reason wording (ORDER_CANCEL_REASON_BUYER_LABELS). */
    reasonLabel: string;
    /** Optional free-text note the admin wrote for the buyer. */
    buyerNote?: string | null;
    refundMethod: "ONLINE" | "NONE";
    /** Pre-formatted amount, e.g. "¥19.90". */
    refundAmountText: string;
    lookupUrl?: string;
    brandName?: string;
}

const noteBlock = {
    backgroundColor: "#f8fafc",
    border: "1px solid #e2e8f0",
    borderRadius: "6px",
    padding: "12px 16px",
    margin: "8px 0",
    fontSize: "14px",
    lineHeight: "20px",
    color: "#1e293b",
    wordBreak: "break-word" as const,
};

function refundSentence(method: OrderCancelledProps["refundMethod"], amountText: string): string | null {
    if (method === "ONLINE") {
        return `订单金额 ${amountText} 已原路退回，到账时间以支付渠道为准（通常 1–3 个工作日）。`;
    }
    return null;
}

export function OrderCancelled({
    orderNo,
    productName,
    variantName,
    reasonLabel,
    buyerNote,
    refundMethod,
    refundAmountText,
    lookupUrl,
    brandName = "Account Mall",
}: OrderCancelledProps) {
    const refund = refundSentence(refundMethod, refundAmountText);
    return (
        <Html lang="zh-CN">
            <Head />
            <Preview>您的订单 {orderNo} 已取消</Preview>
            <Body style={main}>
                <Container style={container}>
                    <Section style={{ margin: "0 0 24px" }}>
                        <Text style={headerBrand}>{brandName}</Text>
                    </Section>

                    <Section style={{ margin: "0 0 8px" }}>
                        <Heading style={heading}>订单已取消</Heading>
                    </Section>

                    <Section style={{ margin: "0 0 4px" }}>
                        <Text style={text}>很抱歉，您的订单已被卖家取消。原因：{reasonLabel}。</Text>
                    </Section>

                    {buyerNote ? (
                        <Section style={noteBlock}>
                            <Text style={{ margin: 0, whiteSpace: "pre-wrap" }}>{buyerNote}</Text>
                        </Section>
                    ) : null}

                    {refund ? (
                        <Section style={{ margin: "0 0 4px" }}>
                            <Text style={text}>{refund}</Text>
                        </Section>
                    ) : null}

                    <Section style={{ margin: "0" }}>
                        <Text style={{ ...textMuted, margin: "0 0 4px" }}>订单号：{orderNo}</Text>
                        <Text style={{ ...textMuted, margin: "0 0 8px" }}>
                            商品：{productName}
                            {variantName ? ` · ${variantName}` : ""}
                        </Text>
                    </Section>

                    {lookupUrl ? (
                        <Section style={{ margin: "16px 0 8px" }}>
                            <Button href={lookupUrl} style={button}>
                                查看订单
                            </Button>
                        </Section>
                    ) : null}

                    <Hr style={divider} />
                    <Section>
                        <Text style={footer}>{brandName} · 订单通知</Text>
                    </Section>
                </Container>
            </Body>
        </Html>
    );
}

export default OrderCancelled;
