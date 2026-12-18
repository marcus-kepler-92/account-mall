-- CreateEnum
CREATE TYPE "OrderCancelReason" AS ENUM ('OUT_OF_STOCK', 'CANNOT_FULFILL', 'BUYER_REQUEST', 'PRICE_ERROR', 'RISK_CONTROL', 'OTHER');

-- CreateEnum
CREATE TYPE "RefundMethod" AS ENUM ('ONLINE', 'NONE');

-- CreateTable
CREATE TABLE "OrderCancellation" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "reason" "OrderCancelReason" NOT NULL,
    "buyerNote" TEXT,
    "internalNote" TEXT,
    "refundMethod" "RefundMethod" NOT NULL,
    "refundAmount" DECIMAL(10,2) NOT NULL,
    "restocked" BOOLEAN NOT NULL DEFAULT false,
    "notifyBuyer" BOOLEAN NOT NULL DEFAULT true,
    "fromStatus" "OrderStatus" NOT NULL,
    "cancelledBy" TEXT NOT NULL,
    "cancelledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderCancellation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrderCancellation_orderId_key" ON "OrderCancellation"("orderId");

-- CreateIndex
CREATE INDEX "OrderCancellation_cancelledBy_idx" ON "OrderCancellation"("cancelledBy");

-- CreateIndex
CREATE INDEX "OrderCancellation_cancelledAt_idx" ON "OrderCancellation"("cancelledAt");

-- AddForeignKey
ALTER TABLE "OrderCancellation" ADD CONSTRAINT "OrderCancellation_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderCancellation" ADD CONSTRAINT "OrderCancellation_cancelledBy_fkey" FOREIGN KEY ("cancelledBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
