import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { sampleMetrics } from '../../src/admin/sample';
import { sites, type AdminMetrics } from '../../src/admin/metrics';
import { expect, test } from '../support/responsive-fixture';

// The numbers come from the invented sample; no test reaches GA4 or Cloudflare Access.
const sample = sampleMetrics(new Date());
const endpoint = '**/admin/api/metrics?**';

async function open(page: Page, answer: (url: URL) => { status?: number; body: unknown } = () => ({ body: sample })) {
  const requests: string[] = [];
  await page.route(endpoint, route => {
    const url = new URL(route.request().url());
    requests.push(url.search);
    const { status = 200, body } = answer(url);
    return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.goto('/admin/');
  return requests;
}

const layouts = [
  { name: 'Desktop', viewport: { width: 1280, height: 720 } },
  { name: 'Mobile', viewport: { width: 390, height: 844 } },
] as const;

for (const { name, viewport } of layouts) {
  test(`${name}: every trigger shows its people, and the page adds no accessibility violation`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await open(page);
    await expect(page.getByRole('heading', { name: '計測中' })).toBeVisible();
    for (const site of sites) {
      const section = page.getByRole('region', { name: site.name, exact: true });
      for (const trigger of site.triggers) {
        const row = section.getByRole('table', { name: site.name }).getByRole('row').filter({ has: page.getByRole('rowheader', { name: trigger.label, exact: true }) });
        await expect(row.getByText(`${sample.sites[site.id][trigger.id].people}人`, { exact: true })).toBeVisible();
      }
    }
    await expect(page.getByText(/^20\d\d\/\d+\/\d+〜/)).toHaveCount(2);
    const regions = page.getByRole('region', { name: 'yuto-matsui.com', exact: true }).getByRole('region', { name: '地域' });
    await expect(regions.getByRole('listitem').first()).toHaveText(`東京${sample.attributes.portfolio.region[0].people}人`);
    for (const summary of await page.getByText('週別データ').all()) await summary.click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    // The shared header's wordmark is the one known entry; see accessibility.spec.ts.
    const found = violations.flatMap(({ id, nodes }) => nodes.map(({ target }) => `${id} ${String(target).replace(/__[\w-]{5}$/, '')}`));
    expect(found).toEqual(name === 'Desktop' ? ['label-content-name-mismatch .founder_wordmark'] : []);
  });
}

test('the page itself is not measured, indexed, or shipped with the sample', async ({ page }) => {
  const google: string[] = [];
  page.on('request', request => { if (/google/.test(new URL(request.url()).hostname)) google.push(request.url()); });
  await open(page, () => ({ status: 503, body: { code: 'access_configuration' } }));
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Cloudflare Access');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
  await expect(page.getByText('見本データ')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'COMPASS' })).toHaveCount(0);
  expect(google).toEqual([]);
});

test('period and country reload the numbers once each and are remembered', async ({ page }) => {
  const requests = await open(page, url => ({ body: { ...sample, days: Number(url.searchParams.get('days')), country: url.searchParams.get('country') } }));
  await expect(page.getByRole('heading', { name: 'COMPASS', exact: true })).toBeVisible();
  await page.getByRole('radio', { name: '直近90日' }).check();
  await expect.poll(() => requests.length).toBe(2);
  await page.getByRole('radio', { name: '全世界' }).check();
  await expect.poll(() => requests.length).toBe(3);
  await page.getByRole('radio', { name: '国内' }).check();
  await page.getByRole('radio', { name: '直近28日' }).check();
  await expect(page.getByRole('radio', { name: '直近28日' })).toBeChecked();
  expect(requests).toEqual(['?days=28&country=jp', '?days=90&country=jp', '?days=90&country=all']);
});

test('silent records and an expired sign-in say what to do', async ({ page }) => {
  const silent: AdminMetrics = structuredClone(sample);
  silent.sites.compass.visitors.lastRecorded = null;
  silent.inquiries = { ...silent.inquiries!, accepted: 2, recorded: 0 };
  let signedOut = false;
  await open(page, () => (signedOut ? { status: 403, body: { code: 'signed_out' } } : { body: silent }));
  await expect(page.getByRole('heading', { name: '要確認' })).toBeVisible();
  const health = page.getByRole('region', { name: 'Analytics', exact: true });
  await expect(health).toContainText('COMPASS　90日以上 記録なし');
  await expect(health).toContainText('問い合わせ　受付2件 / GA4 0件');
  signedOut = true;
  await page.getByRole('radio', { name: '直近90日' }).check();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('ログインの期限切れ');
  await expect(page.getByRole('button', { name: '再ログイン' })).toBeVisible();
});

test('every outside link of the portfolio is counted by one of its triggers', async ({ page }) => {
  const portfolio = sites.find(({ id }) => id === 'portfolio')!;
  const starts = portfolio.triggers.flatMap(({ links }) => links ?? []);
  const own = [portfolio.origin, 'http://127.0.0.1:8798', 'https://compass-official.pages.dev'];
  for (const path of ['/', '/en/']) {
    await page.goto(path);
    const links = await page.locator('a[href^="http"]').evaluateAll(anchors => anchors.map(anchor => (anchor as HTMLAnchorElement).href));
    // Photo credits are attributions, not something the owner evaluates.
    const outside = links.filter(link => !own.includes(new URL(link).origin) && !/(^|\.)(unsplash\.com|pexels\.com|oist\.jp|wikimedia\.org)$/.test(new URL(link).hostname));
    expect(outside.length).toBeGreaterThan(5);
    expect(outside.filter(link => !starts.some(start => link.startsWith(start)))).toEqual([]);
  }
});
