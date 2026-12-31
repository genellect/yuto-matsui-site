import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import type { ReactNode } from "react";
import { site } from "../../../site";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-blog-latin" });

// The pages are named page.preview.tsx: next.config.ts leaves them out of the production build.
export const metadata: Metadata = {
  metadataBase: new URL(site.origin),
  authors: [{ name: "Yuto Matsui / 松井優知" }],
  robots: { index: false, follow: false },
  icons: { icon: [{ url: "/images/compass-mark.svg?v=20260713", type: "image/svg+xml", sizes: "any" }] },
  formatDetection: { telephone: false, date: false }
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#ffffff" };

export default function BlogLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="ja" className={inter.variable}>
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}
