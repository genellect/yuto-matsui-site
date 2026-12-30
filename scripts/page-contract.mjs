import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

/** The sitemap that follows from the page list. public/sitemap.xml must equal it. */
export function renderSitemap(pages, origin) {
  const entries = pages.filter((page) => page.robots === 'index, follow').map((page) => {
    const translations = page.translations ?? [];
    const alternates = [...translations.map(({ lang, path }) => [lang, path]), ...(translations.length ? [['x-default', translations[0].path]] : [])]
      .map(([lang, path]) => `    <xhtml:link rel="alternate" hreflang="${lang}" href="${origin}${path}" />\n`).join('');
    return `  <url>\n    <loc>${origin}${page.path}</loc>\n${alternates}  </url>\n`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries.join('')}</urlset>\n`;
}

const attribute = (html, tag, key, value, wanted) => {
  const found = [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>`, 'g'))].map(([element]) => element).find((element) => element.includes(`${key}="${value}"`));
  return found?.match(new RegExp(`\\b${wanted}="([^"]*)"`))?.[1];
};
const withSlash = (url) => (url?.endsWith('/') ? url : `${url}/`);

/** What every page promises, checked on the exported HTML. */
export function checkPage(page, html, { origin, measurementId }) {
  const at = (text) => `${page.path}: ${text}`;
  assert.equal(html.match(/<html\b[^>]*\blang="([^"]*)"/)?.[1], page.lang, at('lang'));
  assert.equal((html.match(/<h1\b/g) ?? []).length, 1, at('one h1'));
  assert(html.match(/<title>([^<]+)/)?.[1].trim(), at('title'));
  assert.equal(attribute(html, 'meta', 'name', 'robots', 'content'), page.robots, at('robots'));
  assert.equal(html.includes(measurementId), page.analytics, at(page.analytics ? 'GA4 is missing' : 'GA4 must not load'));
  if (page.analytics) assert(html.includes('portfolio-linker-url-cleanup'), at('LinkerUrlCleanup is missing'));
  if (page.audience === 'public') {
    assert.equal(withSlash(attribute(html, 'link', 'rel', 'canonical', 'href')), origin + page.path, at('canonical'));
    assert(attribute(html, 'meta', 'name', 'description', 'content'), at('description'));
    // A page created under the (ja) layout inherits COMPASS's metadata unless it sets its own.
    assert.equal(attribute(html, 'meta', 'property', 'og:site_name', 'content'), 'Yuto Matsui', at('og:site_name'));
    assert.equal(withSlash(attribute(html, 'meta', 'property', 'og:url', 'content')), origin + page.path, at('og:url'));
  }
  for (const { lang, path } of page.translations ?? []) {
    const alternate = [...html.matchAll(/<link\b[^>]*rel="alternate"[^>]*>/g)].map(([element]) => element).find((element) => element.includes(`hrefLang="${lang}"`) || element.includes(`hreflang="${lang}"`));
    assert.equal(withSlash(alternate?.match(/href="([^"]*)"/)?.[1]), origin + path, at(`alternate ${lang}`));
  }
}

/** Paths of every exported page, without Next's error pages and the cutover copy of the top page. */
export async function exportedPaths(directory = 'out') {
  const files = await readdir(directory, { recursive: true });
  return files.map((file) => file.replaceAll('\\', '/')).filter((file) => /(^|\/)index\.html$/.test(file))
    .map((file) => `/${file.slice(0, -'index.html'.length)}`)
    .filter((path) => !['/404/', '/_not-found/', '/founder/'].includes(path)).sort();
}

export async function checkPages(pages, site, directory = 'out') {
  assert.deepEqual(await exportedPaths(directory), pages.map((page) => page.path).sort(), 'src/pages.ts lists exactly the exported pages');
  for (const page of pages) {
    for (const { path } of page.translations ?? []) {
      assert.deepEqual(pages.find((other) => other.path === path)?.translations, page.translations, `${page.path}: ${path} must list the same translations`);
    }
    checkPage(page, await readFile(`${directory}${page.path}index.html`, 'utf8'), { origin: site.origin, measurementId: site.gaMeasurementId });
  }
  assert.equal(await readFile(`${directory}/sitemap.xml`, 'utf8'), renderSitemap(pages, site.origin), 'sitemap.xml follows src/pages.ts (npm run sitemap)');
}
