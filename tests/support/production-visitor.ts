import type { Page } from '@playwright/test';
import { site } from '../../src/site';

export const productionOrigin = site.origin;
const buildUnderTest = process.env.RESPONSIVE_BASE_URL || 'http://127.0.0.1:8798';

/** Serve the build under test as the production origin. No request reaches production. */
export async function serveAsProduction(page: Page) {
  await page.route(`${productionOrigin}/**`, async route => {
    const url = new URL(route.request().url());
    const response = await route.fetch({ url: new URL(url.pathname + url.search, buildUnderTest).href });
    await route.fulfill({ response });
  });
}

/** Clear the automation flag, as in a person's browser. */
export async function actAsPerson(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false, configurable: true });
  });
}

/** Open the build under the production origin the way a person's browser does. */
export async function visitProductionAsPerson(page: Page) {
  await serveAsProduction(page);
  await actAsPerson(page);
}
