import type { NextConfig } from "next";
import { previewPages } from "./src/preview";
const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  devIndicators: false,
  reactStrictMode: true,
  // `page.preview.tsx` is a page in Preview and development only; production never builds it.
  pageExtensions: previewPages ? ["preview.tsx", "tsx", "ts"] : ["tsx", "ts"]
};
export default nextConfig;
