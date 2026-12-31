import type { Metadata } from "next";
import { site } from "../site";

type Page = { path: string; title: string; description: string; image: string; publishedTime?: string };

export function blogMetadata({ path, title, description, image, publishedTime }: Page): Metadata {
  const url = site.origin + path;
  const shared = { siteName: "Yuto Matsui", locale: "ja_JP", title, description, url, images: [image] };
  return {
    title: `${title} | Yuto Matsui`,
    description,
    alternates: { canonical: url },
    openGraph: publishedTime ? { ...shared, type: "article", publishedTime } : { ...shared, type: "website" },
    twitter: { card: "summary_large_image", title, description, images: [image] }
  };
}
