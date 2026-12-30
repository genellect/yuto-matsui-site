/**
 * Every page this site publishes. The sitemap, the build checks (scripts/page-contract.mjs), the
 * accessibility tests and the design capture all read this list, and the build fails when a page is
 * exported without being listed here. Keep it free of imports: Node scripts load it directly.
 *
 * `/blog/`-style paths under the apex also need the redirect exception in docs/systems/delivery.md.
 */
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
  /** The same page in other languages, itself included. The first entry is also x-default. */
  translations?: readonly { lang: "ja" | "en"; path: string }[];
};

const home = [{ lang: "ja", path: "/" }, { lang: "en", path: "/en/" }] as const;

export const pages: readonly SitePage[] = [
  { path: "/", lang: "ja", robots: "index, follow", analytics: true, audience: "public", translations: home },
  { path: "/en/", lang: "en", robots: "index, follow", analytics: true, audience: "public", translations: home },
  { path: "/contact/", lang: "ja", robots: "noindex, follow", analytics: true, audience: "public" },
  { path: "/admin/", lang: "ja", robots: "noindex, nofollow", analytics: false, audience: "owner" }
];
