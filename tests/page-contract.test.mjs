import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkPage, checkPages, renderSitemap } from '../scripts/page-contract.mjs';
import { pages } from '../src/pages.ts';
import { site } from '../src/site.ts';

const { origin, gaMeasurementId: measurementId } = site;
const article = { path: '/notes/', lang: 'ja', robots: 'index, follow', analytics: true, audience: 'public' };
const html = ({ lang = 'ja', siteName = 'Yuto Matsui', canonical = `${origin}/notes/`, robots = 'index, follow', extra = '' } = {}) => `<!DOCTYPE html><html lang="${lang}"><head><title>Notes</title>
<meta name="description" content="Notes"/><meta name="robots" content="${robots}"/><link rel="canonical" href="${canonical}"/>
<meta property="og:site_name" content="${siteName}"/><meta property="og:url" content="${origin}/notes/"/>
<script id="portfolio-linker-url-cleanup"></script></head><body><h1>Notes</h1>${extra}<script>${measurementId}</script></body></html>`;

test('the committed sitemap follows the page list', async () => {
  assert.equal(await readFile(new URL('../public/sitemap.xml', import.meta.url), 'utf8'), renderSitemap(pages, origin));
});

test('a complete page passes, and each broken promise is named', () => {
  const check = (options, page = article) => () => checkPage(page, html(options), { origin, measurementId });
  assert.doesNotThrow(check());
  assert.throws(check({ siteName: 'COMPASS' }), /og:site_name/);
  assert.throws(check({ canonical: `${origin}/` }), /canonical/);
  assert.throws(check({ lang: 'en' }), /lang/);
  assert.throws(check({ robots: 'noindex, follow' }), /robots/);
  assert.throws(check({ extra: '<h1>Second</h1>' }), /one h1/);
  assert.throws(check({}, { ...article, analytics: false }), /GA4 must not load/);
  assert.throws(check({}, { ...article, translations: [{ lang: 'en', path: '/en/notes/' }] }), /alternate en/);
});

test('an exported page that is not listed stops the build', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'pages-'));
  t.after(() => rm(directory, { recursive: true }));
  await mkdir(join(directory, 'notes'));
  await writeFile(join(directory, 'notes/index.html'), html());
  await writeFile(join(directory, 'sitemap.xml'), renderSitemap([article], origin));
  await checkPages([article], site, directory);
  await assert.rejects(checkPages([], site, directory), /lists exactly the exported pages/);
  await writeFile(join(directory, 'sitemap.xml'), renderSitemap([], origin));
  await assert.rejects(checkPages([article], site, directory), /sitemap/);
});
