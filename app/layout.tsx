import type { Metadata } from "next";
import { Baloo_2, Nunito } from "next/font/google";

import { GoogleAnalytics } from "@/components/analytics/google-analytics";
import { PageBackdrop } from "@/components/layout/page-backdrop";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/navigation/site-header";
import { getSiteUrl, isStagingNoindex, SITE_DESCRIPTION, SITE_NAME } from "@/lib/seo";

import "./globals.css";

const titleFont = Baloo_2({
  subsets: ["latin"],
  variable: "--font-title",
  weight: ["600", "700", "800"],
});

const bodyFont = Nunito({
  subsets: ["latin"],
  variable: "--font-body",
  weight: ["400", "600", "700"],
});

const siteUrl = getSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: SITE_NAME,
    template: "%s | UsakoSchool",
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "fr_FR",
    url: "/",
    siteName: SITE_NAME,
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
  },
  ...(isStagingNoindex()
    ? {
        robots: {
          index: false,
          follow: false,
        },
      }
    : {}),
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <body className={`${titleFont.variable} ${bodyFont.variable}`} suppressHydrationWarning>
        <PageBackdrop />
        <div className="app-root">
          <SiteHeader />
          <div className="app-content">{children}</div>
          <SiteFooter />
        </div>
        <GoogleAnalytics />
      </body>
    </html>
  );
}
