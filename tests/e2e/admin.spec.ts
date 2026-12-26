import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { collect, type Report } from '../../src/admin/collect';
import { periodIds, periods, sites, type AdminMetrics, type CountryScope } from '../../src/admin/metrics';
import { inventedVisits } from '../support/admin-visits';
import { answerFrom, type Visit } from '../support/fake-ga4';
import { expect, test } from '../support/responsive-fixture';

// Google's sign-in and GA4 are stand-ins answering from invented visits; nothing reaches Google.
const reportsUrl = 'https://analyticsdata.googleapis.com/**';
const visits = inventedVisits(new Date());
const expected = (scope: CountryScope, from: Visit[] = visits) => collect(async requests => requests.map(answerFrom(from)) as Report[], new Date(), scope);
const savedKeys = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('admin-metrics')).length);

/** Google's script, reduced to what the page uses. `answer` is what the pop-up ends with. */
const signInScript = (answer: string) => `window.google = { accounts: { oauth2: {
  initTokenClient(options) { return { requestAccessToken() { window.__asked = [options.client_id, options.scope]; setTimeout(() => { ${answer} }, 20); } }; },
  hasGrantedAllScopes: (answer, scope) => (answer.scope || '').includes(scope),
  revoke(token) { window.__revoked = token; }
} } };`;
const granted = "options.callback({ access_token: 'test-token', expires_in: 3599, scope: options.scope })";

type Answer = (requests: unknown[]) => { status?: number; body: unknown };
const from = (list: Visit[]): Answer => requests => ({ body: { reports: requests.map(answerFrom(list)) } });

async function open(page: Page, { answer = from(visits), popup = granted }: { answer?: Answer; popup?: string } = {}) {
  const ga4 = { answer, calls: 0 };
  await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({ contentType: 'text/javascript', body: signInScript(popup) }));
  // The build carries the real client ID, or none before it exists; the tests bring their own.
  await page.route('**/admin/', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace(/clientId\\":\\"[^"\\]*\\"/, 'clientId\\":\\"test.apps.googleusercontent.com\\"') });
  });
  await page.route(reportsUrl, route => {
    ga4.calls += 1;
    expect(route.request().headers().authorization).toBe('Bearer test-token');
    const { status = 200, body } = ga4.answer(route.request().postDataJSON().requests);
    return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.goto('/admin/');
  return ga4;
}
const main = (page: Page) => page.getByRole('main');
const enter = (page: Page) => main(page).getByRole('button', { name: 'Googleでログイン' }).click();
async function openSignedIn(page: Page, options?: Parameters<typeof open>[1]) {
  const ga4 = await open(page, options);
  await enter(page);
  await expect.poll(() => savedKeys(page)).toBe(2);
  return ga4;
}

const layouts = [
  { name: 'Desktop', viewport: { width: 1280, height: 720 } },
  { name: 'Mobile', viewport: { width: 390, height: 844 } },
] as const;

for (const { name, viewport } of layouts) {
  test(`${name}: every trigger shows its people, and the page adds no accessibility violation`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openSignedIn(page);
    const numbers = await expected('jp');
    await expect(page.getByRole('heading', { name: '計測中' })).toBeVisible();
    for (const site of sites) {
      const section = page.getByRole('region', { name: site.name, exact: true });
      for (const trigger of site.triggers) {
        const row = section.getByRole('table', { name: site.name }).getByRole('row').filter({ has: page.getByRole('rowheader', { name: trigger.label, exact: true }) });
        await expect(row.getByText(`${numbers.sites[site.id][trigger.id].people.d30}人`, { exact: true })).toBeVisible();
      }
    }
    await expect(page.getByText(/^20\d\d\/\d+\/\d+〜/)).toHaveCount(2); // the period and the one before
    const regions = page.getByRole('region', { name: 'yuto-matsui.com', exact: true }).getByRole('region', { name: '地域' });
    await expect(regions.getByRole('listitem').first()).toHaveText(`東京${numbers.attributes.portfolio.region.d30[0].people}人`);
    for (const summary of await page.getByText('日別データ').all()) await summary.click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    // The shared header's wordmark is the one known entry; see accessibility.spec.ts.
    const found = violations.flatMap(({ id, nodes }) => nodes.map(({ target }) => `${id} ${String(target).replace(/__[\w-]{5}$/, '')}`));
    expect(found).toEqual(name === 'Desktop' ? ['label-content-name-mismatch .founder_wordmark'] : []);
  });
}

test('before signing in the page is a name and a button, and asks GA4 for nothing; it is not measured or indexed', async ({ page }) => {
  const tags: string[] = [];
  page.on('request', request => { if (/googletagmanager|google-analytics/.test(new URL(request.url()).hostname)) tags.push(request.url()); });
  const ga4 = await open(page);
  await expect(page.getByRole('heading', { name: 'Admin', exact: true })).toBeVisible();
  await expect(page.locator('body')).toHaveText(/^\s*Admin\s*Googleでログイン\s*$/, { useInnerText: true });
  await expect(page.getByRole('link')).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
  await expect(page.getByText('見本データ')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'COMPASS' })).toHaveCount(0);
  expect(ga4.calls).toBe(0);
  expect(tags).toEqual([]);
  await enter(page);
  await expect(page.getByRole('heading', { name: 'COMPASS', exact: true })).toBeVisible();
  // Read-only access to Analytics is all that is asked for.
  expect(await page.evaluate(() => (window as any).__asked)).toEqual(['test.apps.googleusercontent.com', 'https://www.googleapis.com/auth/analytics.readonly']);
});

test('every period is on the page at once, and switching asks GA4 for nothing', async ({ page }) => {
  const ga4 = await openSignedIn(page);
  const [japan, world] = await Promise.all([expected('jp'), expected('all')]);
  const calls = ga4.calls;
  const visitors = page.getByRole('group', { name: 'COMPASSの閲覧者' });
  const texts = (numbers: AdminMetrics) => periodIds.map(id => `${periods[id].label}${numbers.sites.compass.visitors.people[id]}人`);
  await expect(visitors.getByRole('button')).toHaveText(texts(japan));
  const scrolled = page.getByRole('table', { name: 'COMPASS' }).getByRole('row').filter({ hasText: '90%スクロール' });
  for (const id of periodIds) {
    await page.getByRole('radio', { name: periods[id].label, exact: true }).check();
    await expect(scrolled).toContainText(`${japan.sites.compass.scroll.people[id]}人`);
    await expect(visitors.locator('[aria-pressed="true"]')).toContainText(periods[id].label);
  }
  await visitors.getByRole('button', { name: /^7日/ }).click();
  await expect(page.getByRole('radio', { name: '7日', exact: true })).toBeChecked();
  await page.getByRole('radio', { name: '全世界' }).check();
  expect(texts(world)).not.toEqual(texts(japan));
  await expect(visitors.getByRole('button')).toHaveText(texts(world));
  expect(ga4.calls).toBe(calls);
});

test('the period switch stays in reach at the end of the page', async ({ page }) => {
  await openSignedIn(page);
  for (const { viewport } of layouts) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => scrollTo({ top: document.querySelector('#compass')!.getBoundingClientRect().bottom + scrollY - innerHeight, behavior: 'instant' }));
    await expect(page.getByRole('radio', { name: '全期間' })).toBeInViewport();
    await page.getByRole('radio', { name: '全期間' }).check();
    await page.getByRole('radio', { name: '30日', exact: true }).check();
  }
});

test('the next visit opens with the last numbers, and refreshes them on request', async ({ page }) => {
  const ga4 = await openSignedIn(page);
  const month = page.getByRole('group', { name: 'yuto-matsui.comの閲覧者' }).getByRole('button', { name: /^30日/ });
  const before = `30日${(await expected('jp')).sites.portfolio.visitors.people.d30}人`;
  await expect(month).toHaveText(before);
  // The tab was closed: the token is gone, the numbers are not.
  await page.evaluate(() => sessionStorage.clear());
  const more: Visit[] = [...visits, ...Array.from({ length: 50 }, (_, index) => ({ ...visits[0], day: visits[0].day, person: `new-${index}`, country: 'Japan' }))];
  ga4.answer = from(more);
  const calls = ga4.calls;
  await page.reload();
  await expect(month).toHaveText(before);
  expect(ga4.calls).toBe(calls);
  await main(page).getByRole('button', { name: '更新' }).click();
  await expect(month).toHaveText(`30日${(await expected('jp', more)).sites.portfolio.visitors.people.d30}人`);
  // Within the hour a reload refreshes by itself.
  const again = ga4.calls;
  await page.reload();
  await expect.poll(() => ga4.calls).toBeGreaterThan(again);
});

test('a site without records is reported', async ({ page }) => {
  await openSignedIn(page, { answer: from(visits.filter(({ host }) => host !== 'compass-official.pages.dev')) });
  await expect(page.getByRole('heading', { name: '要確認' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Analytics', exact: true })).toContainText('COMPASS　記録なし');
});

test('an account without access to the property keeps no numbers; signing out removes them too', async ({ page }) => {
  const ga4 = await openSignedIn(page);
  ga4.answer = () => ({ status: 403, body: { error: { status: 'PERMISSION_DENIED' } } });
  await page.reload();
  await expect(main(page).getByRole('alert')).toContainText('GA4の閲覧権限なし403 PERMISSION_DENIED');
  await expect(page.getByRole('heading', { name: 'COMPASS', exact: true })).toHaveCount(0);
  expect(await savedKeys(page)).toBe(0);

  ga4.answer = from(visits);
  await enter(page);
  await expect.poll(() => savedKeys(page)).toBe(2);
  await main(page).getByRole('button', { name: 'ログアウト' }).click();
  await expect(page.getByRole('heading', { name: 'Admin', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'COMPASS', exact: true })).toHaveCount(0);
  expect(await savedKeys(page)).toBe(0);
  expect(await page.evaluate(() => [(window as any).__revoked, sessionStorage.length])).toEqual(['test-token', 0]);
});

test('refusing the permission at sign-in removes the numbers kept from before', async ({ page }) => {
  await openSignedIn(page);
  await page.evaluate(() => sessionStorage.clear());
  await page.unroute('https://accounts.google.com/gsi/client');
  await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({ contentType: 'text/javascript', body: signInScript("options.callback({ access_token: 'test-token', expires_in: 3599, scope: '' })") }));
  await page.reload();
  await main(page).getByRole('button', { name: '更新' }).click();
  await expect(main(page).getByRole('alert')).toContainText('GA4の閲覧権限なし');
  await expect(page.getByRole('heading', { name: 'COMPASS', exact: true })).toHaveCount(0);
  expect(await savedKeys(page)).toBe(0);
});

test('numbers that arrive after signing out are dropped', async ({ page }) => {
  await openSignedIn(page);
  // The reload refreshes by itself; its answers are held until after the sign-out.
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  let answered = 0;
  await page.unroute(reportsUrl);
  await page.route(reportsUrl, async route => {
    await held;
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(from(visits)(route.request().postDataJSON().requests).body) });
    answered += 1;
  });
  await page.reload();
  await expect(main(page).getByText('更新中')).toBeVisible();
  await main(page).getByRole('button', { name: 'ログアウト' }).click();
  await expect(page.getByRole('heading', { name: 'Admin', exact: true })).toBeVisible();
  release();
  await expect.poll(() => answered).toBeGreaterThanOrEqual(8);
  await page.waitForTimeout(500);
  await expect(page.getByRole('heading', { name: 'Admin', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'COMPASS', exact: true })).toHaveCount(0);
  expect(await savedKeys(page)).toBe(0);
});

for (const [name, popup, text] of [
  ['closed', "options.error_callback({ type: 'popup_closed' })", 'ログインの中止popup_closed'],
  ['refused by Google', "options.callback({ error: 'access_denied' })", 'ログインの中止access_denied'],
  ['blocked', "options.error_callback({ type: 'popup_failed_to_open' })", 'ポップアップのブロックpopup_failed_to_open'],
  ['finished without the permission', "options.callback({ access_token: 'test-token', expires_in: 3599, scope: '' })", 'GA4の閲覧権限なしanalytics.readonly'],
] as const) test(`a sign-in window that was ${name} can be tried again`, async ({ page }) => {
  const ga4 = await open(page, { popup });
  await enter(page);
  await expect(main(page).getByRole('alert')).toContainText(text);
  await expect(main(page).getByRole('button', { name: 'Googleでログイン' })).toBeVisible();
  expect(ga4.calls).toBe(0);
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
