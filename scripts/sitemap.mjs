// Rewrites public/sitemap.xml from src/pages.ts. The file stays in the repository because the
// production check compares the live sitemap with it.
import { writeFile } from 'node:fs/promises';
import { pages } from '../src/pages.ts';
import { site } from '../src/site.ts';
import { renderSitemap } from './page-contract.mjs';

await writeFile('public/sitemap.xml', renderSitemap(pages, site.origin));
