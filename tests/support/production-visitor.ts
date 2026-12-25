import type { Page } from '@playwright/test';
import { site } from '../../src/site';
import { test as base } from './responsive-fixture';

export const productionOrigin = site.origin;
const buildUnderTest = process.env.RESPONSIVE_BASE_URL || 'http://127.0.0.1:8798';

const finished = new WeakSet<Page>();

/**
 * Requests can still be in flight when a test ends (lazy images, dynamic
 * imports). Mark the page as finished so that serveAsProduction drops them
 * instead of failing a test whose assertions have passed.
 */
export const test = base.extend({
  page: async ({ page }, use) => {
    await use(page);
    finished.add(page);
  },
});

/**
 * Serve the build under test as the production origin. The route stays in
 * place until the page closes, so no request reaches production.
 */
export async function serveAsProduction(page: Page) {
  await page.route(`${productionOrigin}/**`, async route => {
    const url = new URL(route.request().url());
    try {
      const response = await route.fetch({ url: new URL(url.pathname + url.search, buildUnderTest).href });
      await route.fulfill({ response });
    } catch (error) {
      // Errors during the test still fail it.
      if (!finished.has(page)) throw error;
    }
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
