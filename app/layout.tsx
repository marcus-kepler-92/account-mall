import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/app/components/theme-provider";
import { SiteNameProvider } from "@/app/components/site-name-provider";
import { PromoCodeSync } from "@/app/components/promo-code-sync";
import { QueryProvider } from "@/app/components/query-provider";
import { NetworkStatusBar } from "@/app/components/network-status-bar";
import { AnalyticsClient } from "@/app/components/analytics-client";
import { ClarityScript } from "@/app/components/clarity-script";
import { CustomerServiceFab } from "@/app/components/customer-service-fab";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import { config } from "@/lib/config";

import "./globals.css";
// assistant-ui markdown streaming caret (the blinking dot at the end of the
// last text node while a message is still streaming). Imported globally so
// the chat bubble's `aui-md` className picks it up.
import "@assistant-ui/react-markdown/styles/dot.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

const siteTitle = config.siteName;
const siteDescription = config.siteDescription;
const siteUrl = config.siteUrl;
const contactEmail = config.contactEmail;

export const metadata: Metadata = {
  title: {
    default: siteTitle,
    template: `%s | ${siteTitle}`,
  },
  description: siteDescription,
  metadataBase: new URL(siteUrl),
  // No site-wide `alternates.canonical`: it is inherited by every page that
  // doesn't override it, which canonicalised e.g. /orders/lookup to the
  // homepage. Each indexable page declares its own canonical instead.
  openGraph: {
    title: siteTitle,
    description: siteDescription,
    url: siteUrl,
    siteName: siteTitle,
    locale: "zh_CN",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: siteTitle,
    description: siteDescription,
  },
  other: {
    "impact-site-verification": "54ebfbbe-aa0f-48e0-b628-c96303509e9f",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const organizationId = `${siteUrl}/#organization`
  const websiteId = `${siteUrl}/#website`

  const jsonLdGraph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": organizationId,
        name: siteTitle,
        alternateName: ["空域", "VoidLogins", "苹果ID商城"],
        url: siteUrl,
        // Google requires the Organization logo to be ≥112×112px; a favicon.ico
        // is explicitly unsuitable. apple-icon.png is 180×180 and crawlable.
        logo: `${siteUrl}/apple-icon.png`,
        description: siteDescription,
        // contactPoint is a recommended trust signal — only emit it when a real
        // support address is configured, never a placeholder.
        ...(contactEmail && {
          contactPoint: {
            "@type": "ContactPoint",
            contactType: "customer support",
            email: contactEmail,
          },
        }),
      },
      {
        "@type": "WebSite",
        "@id": websiteId,
        url: siteUrl,
        name: siteTitle,
        description: siteDescription,
        inLanguage: "zh-CN",
        publisher: { "@id": organizationId },
        // No SearchAction: Google retired the sitelinks search box (Nov 2024)
        // and `?tag=` is a tag filter, not a free-text search endpoint.
      },
    ],
  }

  const jsonLdSafe = JSON.stringify(jsonLdGraph).replace(/</g, "\\u003c")

  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {/* BotID is disabled across the board for now.
            Even on VERCEL_ENV=production, the /_vercel/botid/... endpoint
            is only provisioned on Vercel-managed vercel.app domains;
            on custom domains (voidlogins.com) the script 404s and the
            BotID client SDK enters an infinite retry loop that locks up
            the browser tab. Re-enable once Vercel BotID supports custom
            domains (or after we wire route-level provisioning). */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLdSafe }}
        />
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <QueryProvider>
            <NuqsAdapter>
              <SiteNameProvider
                siteName={config.siteName}
                siteDescription={config.siteDescription}
                siteTagline={config.siteTagline}
                siteSubtitle={config.siteSubtitle}
                adminPanelLabel={config.adminPanelLabel}
              >
                <PromoCodeSync />
                {children}
                <Toaster toastOptions={{ actionButtonStyle: { backgroundColor: "var(--primary)", color: "var(--primary-foreground)" } }} />
                <AnalyticsClient />
                <ClarityScript />
                <NetworkStatusBar />
                <CustomerServiceFab />
              </SiteNameProvider>
            </NuqsAdapter>
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
