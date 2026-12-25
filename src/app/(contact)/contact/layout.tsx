import { LinkerUrlCleanup } from "../../../shared/analytics/LinkerUrlCleanup";
import { PortfolioAnalytics } from "../../../shared/analytics/PortfolioAnalytics";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { site } from "../../../site";
import { contactMetadataCopy } from "../../../contact/copy";

const canonical = `${site.origin}/contact/`;

export const metadata: Metadata = {
  metadataBase: new URL(site.origin),
  title: contactMetadataCopy.title,
  description: contactMetadataCopy.description,
  authors: [{ name: "Yuto Matsui / 松井優知" }],
  alternates: { canonical },
  robots: { index: false, follow: true },
  icons: {
    icon: [{ url: "/images/compass-mark.svg?v=20260713", type: "image/svg+xml", sizes: "any" }]
  },
  openGraph: {
    locale: "ja_JP",
    type: "website",
    siteName: "Yuto Matsui",
    title: contactMetadataCopy.title,
    description: contactMetadataCopy.description,
    url: canonical
  },
  twitter: {
    card: "summary",
    title: contactMetadataCopy.title,
    description: contactMetadataCopy.description
  },
  formatDetection: { telephone: false }
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f6f8f7" };

export default function ContactLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="ja" suppressHydrationWarning>
      <head>
        <LinkerUrlCleanup />
        <script dangerouslySetInnerHTML={{ __html: 'document.documentElement.classList.add("js")' }} />
      </head>
      <body style={{ margin: 0 }}>
        {children}
        <PortfolioAnalytics id="portfolio-contact-analytics" />
      </body>
    </html>
  );
}
