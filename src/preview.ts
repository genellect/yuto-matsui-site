/**
 * Whether pages named `page.preview.tsx` are built: in Cloudflare's Preview deployments, in
 * `next dev`, and where PREVIEW_PAGES=1 asks for them. Production and a plain build leave them out.
 */
export const previewPages: boolean =
  process.env.CF_PAGES_BRANCH === "main" ? false
    : process.env.PREVIEW_PAGES === "1" || Boolean(process.env.CF_PAGES_BRANCH) || process.env.NODE_ENV === "development";
