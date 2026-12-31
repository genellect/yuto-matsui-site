/**
 * Every page this site publishes. The sitemap, the build checks (scripts/page-contract.mjs), the
 * accessibility tests and the design capture all read this list, and the build fails when a page is
 * exported without being listed here. Node scripts load it directly, so imports name the `.ts` file.
 *
 * `/blog/`-style paths under the apex also need the redirect exception in docs/systems/delivery.md.
 */
import { readPosts } from "./blog/posts.ts";
import { previewPages } from "./preview.ts";

export type SitePage = {
  /** Public path, with the trailing slash. */
  path: `/${string}` | "/";
  lang: "ja" | "en";
  /** Exact robots directive. Only "index, follow" pages belong in the sitemap. */
  robots: "index, follow" | "noindex, follow" | "noindex, nofollow";
  /** Whether GA4 runs on the page. */
  analytics: boolean;
  /** "owner" pages are left out of the visitor-facing tests and captures. */
  audience: "public" | "owner";
  /** Pages drawn by the same template. Browser tests and captures open only the first of them. */
  template?: string;
  /** The same page in other languages, itself included. The first entry is also x-default. */
  translations?: readonly { lang: "ja" | "en"; path: string }[];
};

const home = [{ lang: "ja", path: "/" }, { lang: "en", path: "/en/" }] as const;

const blogPage = { lang: "ja", robots: "noindex, nofollow", analytics: false, audience: "public" } as const;
const blog: readonly SitePage[] = [
  { path: "/blog/", ...blogPage },
  ...readPosts().map(({ slug }) => ({ path: `/blog/${slug}/`, ...blogPage, template: "article" }) as const)
];

export const pages: readonly SitePage[] = [
  { path: "/", lang: "ja", robots: "index, follow", analytics: true, audience: "public", translations: home },
  { path: "/en/", lang: "en", robots: "index, follow", analytics: true, audience: "public", translations: home },
  { path: "/contact/", lang: "ja", robots: "noindex, follow", analytics: true, audience: "public" },
  { path: "/admin/", lang: "ja", robots: "noindex, nofollow", analytics: false, audience: "owner" },
  ...(previewPages ? blog : [])
];

/** What browser tests and captures open: every public page, and one page of each template. */
export const visitorPages = pages.filter((page, index) =>
  page.audience === "public" && (!page.template || pages.findIndex(({ template }) => template === page.template) === index));
