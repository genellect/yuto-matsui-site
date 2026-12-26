import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

// No GA4 here: opening this page must not add to the numbers it shows.
export const metadata: Metadata = {
  title: "Analytics | yuto-matsui.com",
  robots: { index: false, follow: false },
  icons: { icon: [{ url: "/images/compass-mark.svg?v=20260713", type: "image/svg+xml", sizes: "any" }] },
  formatDetection: { telephone: false, date: false }
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f7fbff" };

export default function AdminLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="ja">
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}
