# 手动发货订单取消 + 备注 设计

> 日期：2026-12-18
> 状态：已实现

## 背景

MANUAL（人工发货）订单付款后进入 `AWAITING_FULFILLMENT` / `PROCESSING`，此前只有两条出路：

- 发货 → `COMPLETED`
- 通过 `PATCH/DELETE /api/orders/[id]` 直接写 `CLOSED`（无 UI 入口，只回补库存）

后者有三个问题：

1. **钱没退**：买家已付款，订单被关掉，系统里没有任何退款动作或记录。
2. **没有原因**：买家只看到"订单已关闭"，不知道为什么；运营事后也查不到是谁、为什么关的。
3. **库存回补是硬编码**：因为"缺货/做不了"取消时，自动 +1 库存会把实际卖不了的 SKU 又放出来。

## 目标

后台对**已付款、未发货**的 MANUAL 订单提供一个完整的「取消订单」动作：

- 一次完成：状态流转 + 原路退款 + 库存处理 + 留痕 + 通知买家
- **已付款订单取消必须原路退款**：只走支付渠道（z-pay）退款，退款成功才取消；没有"线下退款、只登记"的选项
- 记录取消原因、给买家看的说明、仅后台可见的内部备注
- 买家在订单查询页 / 支付成功页能看到"订单已取消"、原因、说明和退款去向

## 非目标

- 买家自助取消（仍然只能联系客服，由后台操作）
- 部分退款（MANUAL 订单 quantity 恒为 1，只做全额）
- 取消后撤销 / 恢复订单（终态，不可逆）
- 待付款（`PENDING`）订单：沿用现有「关闭订单」；已完成订单：沿用现有「退款」
- 企微推送取消事件

## 适用范围

| 订单状态 | 后台可用动作 |
|---|---|
| `PENDING` | 关闭订单（现有） |
| `AWAITING_FULFILLMENT` / `PROCESSING` | 接单 / 发货 / **取消订单（新增）** |
| `COMPLETED` | 退款（现有） |
| `REFUNDED` / `CLOSED` | 只读 |

`PATCH/DELETE /api/orders/[id]` 对 `AWAITING_FULFILLMENT` / `PROCESSING` 订单不再允许直接关单，返回 409 并提示走取消流程，保证每一单已付款订单的取消都有退款记录。

## 取消表单

| 字段 | 必填 | 说明 |
|---|---|---|
| 取消原因 | 是 | 缺货 / 无法发货 / 买家申请取消 / 价格或信息错误 / 风控拦截 / 其他 |
| 退款 | — | 不可选，由服务端按订单金额决定：金额 > 0 一律**原路退款**（z-pay）；金额为 0 为"无需退款"。未配置 z-pay 时已付款订单不能取消，弹窗给出提示并禁用提交 |
| 给买家的说明 | 否 | ≤500 字，展示在买家订单页和邮件里 |
| 内部备注 | 原因选"其他"时必填 | ≤2000 字，仅后台可见 |

z-pay 拒绝退款或请求失败时订单保持原状、不取消；运营需先在支付后台处理，或改为发货。
| 回补库存 | — | 仅商品开启库存跟踪时显示。默认勾选；原因为"缺货""无法发货"时默认不勾 |
| 邮件通知买家 | — | 默认勾选；仍受全局邮件开关 `ORDER_COMPLETION_EMAIL_ENABLED` 约束 |

买家看到的原因文案和后台不同（例如"风控拦截"对买家显示为"订单未通过安全审核"）。

## 状态机

新增：

- `AWAITING_FULFILLMENT → REFUNDED`（MANUAL）
- `PROCESSING → REFUNDED`（MANUAL）

保留 `AWAITING_FULFILLMENT/PROCESSING → CLOSED`，仅供取消流程在**金额为 0** 时使用。

结果状态：

- 已付款（原路退款成功）→ `REFUNDED`，写 `refundedAt`
- 金额为 0 → `CLOSED`

`REFUNDED` / `CLOSED` 都不计入营收、利润、分销统计（现有统计只认 `COMPLETED`）。

## 数据模型

新表 `OrderCancellation`（与 `OrderFulfillment` 对称，1-1，写入即锁定）：

```prisma
enum OrderCancelReason { OUT_OF_STOCK CANNOT_FULFILL BUYER_REQUEST PRICE_ERROR RISK_CONTROL OTHER }
enum RefundMethod { ONLINE NONE }   // 由服务端推导，不由管理员选择

model OrderCancellation {
  id            String            @id @default(cuid())
  orderId       String            @unique
  reason        OrderCancelReason
  buyerNote     String?           @db.Text
  internalNote  String?           @db.Text
  refundMethod  RefundMethod
  refundAmount  Decimal           @db.Decimal(10, 2)
  restocked     Boolean           @default(false)
  notifyBuyer   Boolean           @default(true)
  fromStatus    OrderStatus
  cancelledBy   String
  cancelledAt   DateTime          @default(now())
}
```

`orderId @unique` 是并发兜底：同一订单不会有两条取消记录。

## 执行顺序与并发

`POST /api/admin/orders/[orderId]/cancel` → `lib/cancel-manual-order.ts`

1. 鉴权、Zod 校验
2. 读订单；若已是 `REFUNDED/CLOSED` 且已有取消记录 → 幂等返回成功（不再调支付）
3. 状态机校验（只接受 MANUAL 的 `AWAITING_FULFILLMENT` / `PROCESSING`）
4. 金额 > 0：要求 z-pay 已配置，否则拒绝取消；**事务外**先调 `refundZpayOrder`（不在事务里持有网络调用），失败直接返回，订单不变。金额 = 0：跳过退款
5. 事务：
   - `updateMany WHERE status IN (AWAITING_FULFILLMENT, PROCESSING)` → 目标状态；count=0 视为并发冲突
   - 写 `OrderCancellation`
   - 需要时回补 `ProductVariant.stockQuantity`
   - 取消该订单佣金（MANUAL 在完成时才产生佣金，此处为防御性调用）
6. 事务提交后 fire-and-forget 发买家邮件

在线退款成功但事务失败 / 并发冲突时，与现有退款接口一致：大声打日志，并返回带订单号的明确错误，提示人工对账。

发货（`fulfill`）和接单（`take`）同步改为带状态条件的 `updateMany`，避免"刚取消就被发货"的竞态。

## 买家端

- 订单查询 `POST /api/orders/lookup`：MANUAL 的 `REFUNDED/CLOSED` 订单附带 `cancellation`（买家版原因、说明、退款方式、时间）
- 订单详情、支付成功页：渲染"订单已取消"卡片
  - 原路退款：款项已原路退回，到账时间以支付渠道为准（通常 1–3 个工作日）
- 两个买家端轮询把 `REFUNDED` 视为终态（此前只认 `COMPLETED/CLOSED`，取消后会一直轮询）

## 后台

- 订单详情页的发货面板：未发货时多一个「取消订单」按钮；已取消时展示取消记录（原因、退款方式与金额、库存是否回补、是否通知、操作人、时间、给买家的说明、内部备注）
- 人工发货中心：行操作加「取消」；状态筛选加「已退款」
- 订单列表行操作：MANUAL 未发货订单加「取消订单」
