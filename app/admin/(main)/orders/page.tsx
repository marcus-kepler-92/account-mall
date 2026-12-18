import { prisma } from "@/lib/prisma"
import { getAdminPermissions } from "@/lib/admin-permissions"
import { parseServerSort } from "@/lib/table-sort"
import { formatCurrency } from "@/lib/utils"
import { Clock, CheckCircle2, XCircle, DollarSign, Package, Truck } from "lucide-react"
import {
    parseOrderFilters,
    type OrderFiltersInput,
} from "./orders-filters"
import { OrdersDataTable } from "./orders-data-table"
import type { OrderRow } from "./orders-columns"
import { isZpayConfigured } from "@/lib/zpay"
import { PageHeader, StatCard } from "@/app/admin/components"

export const dynamic = "force-dynamic"

type SearchParams = Promise<{
    page?: string
    pageSize?: string
    status?: string
    search?: string
    email?: string
    orderNo?: string
    dateFrom?: string
    dateTo?: string
    distributorId?: string
    sort?: string
    sortDir?: string
}>

export default async function AdminOrdersPage({
    searchParams,
}: {
    searchParams: SearchParams
}) {
    const rawParams = await searchParams
    const filters = parseOrderFilters(rawParams as OrderFiltersInput)
    const { orderBy } = parseServerSort(
        rawParams.sort ?? null,
        rawParams.sortDir ?? null,
        ["createdAt", "amount", "quantity"] as const,
        { sort: "createdAt", sortDir: "desc" }
    )

    const page = filters.page
    const pageSize = filters.pageSize

    const where: Record<string, unknown> = {}

    if (filters.statusList.length > 0) {
        where.status = { in: filters.statusList }
    }
    if (filters.search) {
        const term = filters.search.trim().toLowerCase()
        where.OR = [
            { email: { contains: term, mode: "insensitive" } },
            { orderNo: { contains: filters.search.trim() } },
        ]
    } else {
        if (filters.email) {
            where.email = filters.email.trim().toLowerCase()
        }
        if (filters.orderNo) {
            where.orderNo = {
                contains: filters.orderNo.trim(),
            }
        }
    }

    let fromDate: Date | undefined
    let toDate: Date | undefined

    if (filters.dateFrom) {
        const parsed = new Date(filters.dateFrom)
        if (!Number.isNaN(parsed.getTime())) {
            fromDate = parsed
        }
    }

    if (filters.dateTo) {
        const parsed = new Date(filters.dateTo)
        if (!Number.isNaN(parsed.getTime())) {
            toDate = parsed
        }
    }

    if (fromDate || toDate) {
        const createdAt: { gte?: Date; lte?: Date } = {}
        if (fromDate) {
            createdAt.gte = fromDate
        }
        if (toDate) {
            createdAt.lte = toDate
        }
        where.createdAt = createdAt
    }

    if (filters.distributorIds.length > 0) {
        where.distributorId = { in: filters.distributorIds }
    }

    const perms = await getAdminPermissions()
    const canReassignDistributor = perms?.canReassignDistributor ?? false
    const isSuperAdmin = perms?.isSuperAdmin ?? false

    const [orders, total, statusCounts, revenueAgg, distributors] = await Promise.all([
        prisma.order.findMany({
            where,
            include: {
                product: {
                    select: {
                        id: true,
                        name: true,
                        productType: true,
                        inventoryTracked: true,
                    },
                },
                distributor: {
                    select: { id: true, name: true, distributorCode: true },
                },
                cards: {
                    select: {
                        status: true,
                    },
                },
            },
            orderBy,
            skip: (page - 1) * pageSize,
            take: pageSize,
        }),
        prisma.order.count({ where }),
        prisma.order.groupBy({
            by: ["status"],
            _count: { id: true },
        }),
        prisma.order.aggregate({
            where: { status: "COMPLETED" },
            _sum: { amount: true },
        }),
        prisma.user.findMany({
            where: { role: "DISTRIBUTOR" },
            select: { id: true, name: true, distributorCode: true },
            orderBy: { name: "asc" },
        }),
    ])

    const orderStats = {
        PENDING: statusCounts.find((c) => c.status === "PENDING")?._count.id ?? 0,
        AWAITING_FULFILLMENT: statusCounts.find((c) => c.status === "AWAITING_FULFILLMENT")?._count.id ?? 0,
        PROCESSING: statusCounts.find((c) => c.status === "PROCESSING")?._count.id ?? 0,
        COMPLETED: statusCounts.find((c) => c.status === "COMPLETED")?._count.id ?? 0,
        CLOSED: statusCounts.find((c) => c.status === "CLOSED")?._count.id ?? 0,
    }
    const totalRevenue = Number(revenueAgg._sum.amount ?? 0)

    const canRefundOnline = isZpayConfigured()
    const serializedOrders: OrderRow[] = orders.map((order) => {
        const cardsCount = order.cards.length
        const reservedCardsCount = order.cards.filter((c) => c.status === "RESERVED").length
        const soldCardsCount = order.cards.filter((c) => c.status === "SOLD").length

        return {
            id: order.id,
            orderNo: order.orderNo,
            email: order.email,
            distributorId: order.distributorId,
            distributor: order.distributor
                ? { id: order.distributor.id, name: order.distributor.name, distributorCode: order.distributor.distributorCode }
                : null,
            product: {
                id: order.product.id,
                name: order.product.name,
                productType: order.product.productType,
                inventoryTracked: order.product.inventoryTracked,
            },
            variantNameSnapshot: order.variantNameSnapshot,
            unitPriceSnapshot: order.unitPriceSnapshot != null
                ? Number(order.unitPriceSnapshot)
                : null,
            quantity: order.quantity,
            amount: Number(order.amount),
            status: order.status,
            paymentMethod: order.paymentMethod,
            paidAt: order.paidAt ? order.paidAt.toISOString() : null,
            createdAt: order.createdAt.toISOString(),
            cardsCount,
            reservedCardsCount,
            soldCardsCount,
            canRefundOnline,
        }
    })

    const buildStatusLink = (
        statusKey: "PENDING" | "AWAITING_FULFILLMENT" | "PROCESSING" | "COMPLETED" | "CLOSED",
    ) => {
        const params = new URLSearchParams()
        const nextList = filters.statusList.includes(statusKey)
            ? filters.statusList.filter((s) => s !== statusKey)
            : [...filters.statusList, statusKey]
        if (nextList.length > 0) {
            params.set("status", nextList.join(","))
        }
        const query = params.toString()
        return `/admin/orders${query ? `?${query}` : ""}`
    }

    return (
        <div className="space-y-6">
            <PageHeader title="订单管理" description="查看和管理客户订单" />

            <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
                <StatCard
                    label="待完成"
                    value={orderStats.PENDING}
                    icon={Clock}
                    borderColor="border-l-warning"
                    iconColor="text-warning"
                    active={filters.statusList.includes("PENDING")}
                    href={buildStatusLink("PENDING")}
                />
                <StatCard
                    label="待发货"
                    value={orderStats.AWAITING_FULFILLMENT}
                    icon={Package}
                    borderColor="border-l-warning"
                    iconColor="text-warning"
                    active={filters.statusList.includes("AWAITING_FULFILLMENT")}
                    href={buildStatusLink("AWAITING_FULFILLMENT")}
                />
                <StatCard
                    label="发货中"
                    value={orderStats.PROCESSING}
                    icon={Truck}
                    borderColor="border-l-warning"
                    iconColor="text-warning"
                    active={filters.statusList.includes("PROCESSING")}
                    href={buildStatusLink("PROCESSING")}
                />
                <StatCard
                    label="已完成"
                    value={orderStats.COMPLETED}
                    icon={CheckCircle2}
                    borderColor="border-l-success"
                    iconColor="text-success"
                    active={filters.statusList.includes("COMPLETED")}
                    href={buildStatusLink("COMPLETED")}
                />
                <StatCard
                    label="已关闭"
                    value={orderStats.CLOSED}
                    icon={XCircle}
                    borderColor="border-l-muted-foreground"
                    iconColor="text-muted-foreground"
                    active={filters.statusList.includes("CLOSED")}
                    href={buildStatusLink("CLOSED")}
                />
                <StatCard
                    label="总营收"
                    value={formatCurrency(totalRevenue)}
                    icon={DollarSign}
                    borderColor="border-l-primary"
                    iconColor="text-primary"
                />
            </div>

            <OrdersDataTable
                data={serializedOrders}
                total={total}
                statusCounts={orderStats}
                distributors={distributors.map((d) => ({
                    id: d.id,
                    name: d.name ?? "",
                    distributorCode: d.distributorCode,
                }))}
                canReassignDistributor={canReassignDistributor}
                isSuperAdmin={isSuperAdmin}
            />
        </div>
    )
}

