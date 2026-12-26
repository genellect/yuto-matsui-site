import type { Page } from '@playwright/test';
import { expect } from '../support/responsive-fixture';
import { actAsPerson, productionOrigin, serveAsProduction, test, visitProductionAsPerson } from '../support/production-visitor';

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

test('?measure=off keeps this browser out of GA4 until ?measure=on', async ({ page }) => {
  await visitProductionAsPerson(page);
  const notices: string[] = [];
  page.on('dialog', dialog => { notices.push(dialog.message()); void dialog.accept(); });
  const off = { webdriver: false, tags: [], configs: [] };
  expect(await analyticsState(page, `${productionOrigin}/?measure=off`)).toEqual(off);
  for (const path of ['/', '/en/', '/contact/']) expect(await analyticsState(page, productionOrigin + path)).toEqual(off);
  expect((await analyticsState(page, `${productionOrigin}/?measure=on`)).configs).toEqual(['G-EHKJ8B8N0Y']);
  expect((await analyticsState(page, `${productionOrigin}/`)).configs).toEqual(['G-EHKJ8B8N0Y']);
  expect(notices).toEqual(['このブラウザーを計測から外しました。', 'このブラウザーを計測に戻しました。']);
});

test('?measure=off says so when the browser cannot keep the choice', async ({ page }) => {
  await visitProductionAsPerson(page);
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error('storage is full'); }; });
  const notices: string[] = [];
  page.on('dialog', dialog => { notices.push(dialog.message()); void dialog.accept(); });
  await analyticsState(page, `${productionOrigin}/?measure=off`);
  expect(notices).toEqual(['設定を保存できませんでした。このブラウザーは計測されます。']);
});
