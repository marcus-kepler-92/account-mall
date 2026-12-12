import { redirect } from "next/navigation"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { getSessionForDistributorArea } from "@/lib/auth-guard"
import { DistributorSidebar } from "@/app/components/distributor-sidebar"
import { DistributorBreadcrumb } from "@/app/components/distributor-breadcrumb"
import { DistributorTopbarActions } from "@/app/components/distributor-topbar-actions"
import { DistributorMobileNav } from "./distributor-mobile-nav"
import { DistributorDisabledNotice } from "./distributor-disabled-notice"
import { VisibilityRefresh } from "@/app/components/visibility-refresh"
import { FloatingChatLoader } from "./floating-chat-loader"
import { DistributorMandatoryAnnouncements } from "./distributor-mandatory-announcements"

export default async function DistributorMainLayout({
    children,
}: {
    children: React.ReactNode
}) {
    const result = await getSessionForDistributorArea()
    if (!result) {
        redirect("/distributor/login")
    }
    // Render a notice instead of redirecting to login: the proxy bounces
    // logged-in distributors off the login page, which would loop.
    if (result.disabled) {
        return <DistributorDisabledNotice />
    }
    if (result.mustChangePassword) {
        redirect("/distributor/change-password")
    }
    const user = result.session.user as { name?: string; email?: string; username?: string; distributorCode?: string | null }

    return (
        <SidebarProvider data-clarity-mask="true">
            <VisibilityRefresh />
            <DistributorMobileNav />
            <DistributorSidebar />
            <SidebarInset className="pb-16 md:pb-0">
                <header className="sticky top-0 z-50 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4">
                    <SidebarTrigger className="-ml-1 hidden md:flex" />
                    <DistributorBreadcrumb />
                    <DistributorTopbarActions
                        name={user.name ?? ""}
                        email={user.email ?? ""}
                        username={user.username ?? ""}
                        distributorCode={user.distributorCode ?? ""}
                    />
                </header>
                <div className="flex-1 min-w-0 p-4 md:p-6">
                    {children}
                </div>
            </SidebarInset>
            <FloatingChatLoader />
            <DistributorMandatoryAnnouncements />
        </SidebarProvider>
    )
}
