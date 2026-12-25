import type { Page } from '@playwright/test';
import { test, expect } from '../support/responsive-fixture';
import { actAsPerson, productionOrigin, serveAsProduction, visitProductionAsPerson } from '../support/production-visitor';

// The shared fixture answers Google's hosts with stubs; nothing is sent.
// `_headers` still preloads the tag file on every host. A preload never runs
// the tag, so these tests check the script element and its command queue.
async function analyticsState(page: Page, url: string) {
  await page.goto(url);
  // Next.js has inserted, and therefore run, the inline analytics script.
  await expect(page.locator('script[id$="-analytics"]')).toHaveCount(1);
  return page.evaluate(() => ({
    webdriver: navigator.webdriver,
    tags: [...document.querySelectorAll<HTMLScriptElement>('script[src*="googletagmanager.com"]')].map(script => script.src),
    configs: [...((window as any).dataLayer ?? [])].filter(command => command[0] === 'config').map(command => command[1]),
  }));
}

for (const path of ['/', '/en/', '/contact/']) {
  test(`${path}: a visitor on the production host runs GA4 once`, async ({ page }) => {
    await visitProductionAsPerson(page);
    expect(await analyticsState(page, productionOrigin + path)).toEqual({
      webdriver: false,
      tags: ['https://www.googletagmanager.com/gtag/js?id=G-EHKJ8B8N0Y'],
      configs: ['G-EHKJ8B8N0Y'],
    });
  });

  test(`${path}: an automated browser on the production host never runs GA4`, async ({ page }) => {
    await serveAsProduction(page);
    expect(await analyticsState(page, productionOrigin + path)).toEqual({ webdriver: true, tags: [], configs: [] });
  });

  test(`${path}: Preview and local hosts never run GA4`, async ({ page }) => {
    await actAsPerson(page);
    expect(await analyticsState(page, path)).toEqual({ webdriver: false, tags: [], configs: [] });
  });
}
