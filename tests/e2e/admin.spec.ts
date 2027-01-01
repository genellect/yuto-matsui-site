import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { collect, type Report } from '../../src/admin/collect';
import { PAGE_ROWS, periodIds, periods, rankPages, sites, type AdminMetrics, type CountryScope } from '../../src/admin/metrics';
import { inventedPaths, inventedVisits } from '../support/admin-visits';
import { answerFrom, type Visit } from '../support/fake-ga4';
import { expect, test } from '../support/responsive-fixture';

// Google's sign-in and the Function are stand-ins answering from invented visits; nothing reaches Google.
const visits = inventedVisits(new Date());
const expected = (scope: CountryScope, from: Visit[] = visits) => collect(async requests => requests.map(answerFrom(from)) as Report[], new Date(), scope);
const savedKeys = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('admin-metrics')).length);

/** Google's script, reduced to what the page uses: it draws a button and answers with who signed in. */
const signInScript = `window.google = { accounts: { id: {
  initialize(options) { window.__options = options; },
  renderButton(parent) { parent.innerHTML = '<button type="button">Google でログイン</button>'; parent.firstChild.onclick = () => window.__options.callback({ credential: 'who-i-am' }); }
} } };`;

type Answer = (requests: unknown[]) => { status?: number; body: unknown };
const from = (list: Visit[]): Answer => requests => ({ body: { reports: requests.map(answerFrom(list)) } });
const refusal = (status: number, error: string, detail = ''): Answer => () => ({ status, body: { error, detail } });

async function open(page: Page, { answer = from(visits) }: { answer?: Answer } = {}) {
  const server = { answer, signIn: null as ReturnType<Answer> | null, session: false, calls: 0, hold: null as Promise<void> | null };
  await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({ contentType: 'text/javascript', body: signInScript }));
  await page.route('**/admin/api', async route => {
    const request = route.request();
    const { credential, requests } = request.postDataJSON() ?? {};
    let reply: ReturnType<Answer> = { body: {} };
    if (request.method() === 'DELETE') server.session = false;
    else if (credential) {
      expect(credential).toBe('who-i-am');
      if (server.signIn) reply = server.signIn;
      else server.session = true;
    } else if (!server.session) reply = refusal(401, 'signed_out')([]);
    else {
      server.calls += 1;
      await server.hold;
      reply = server.answer(requests);
    }
    await route.fulfill({ status: reply.status ?? 200, contentType: 'application/json', body: JSON.stringify(reply.body) });
  });
  await page.goto('/admin/');
  return server;
}
const main = (page: Page) => page.getByRole('main');
const enter = (page: Page) => main(page).getByRole('button', { name: 'Google でログイン' }).click();
async function openSignedIn(page: Page, options?: Parameters<typeof open>[1]) {
  const server = await open(page, options);
  await enter(page);
  await expect.poll(() => savedKeys(page)).toBe(2);
  return server;
}
/** Nothing but the door: no header, no names of sites, no numbers, in sight or in storage. */
async function expectDoor(page: Page) {
  await expect(main(page).getByRole('button', { name: 'Google でログイン' })).toBeVisible();
  await expect(page.getByRole('link')).toHaveCount(0);
  await expect(page.getByRole('heading')).toHaveText(['Admin']);
  expect(await savedKeys(page)).toBe(0);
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
    await expect(page.getByRole('heading', { name: '更新完了' })).toBeVisible();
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
  const server = await open(page);
  await expect(page.getByRole('heading', { name: 'Admin', exact: true })).toBeVisible();
  await expect(page.locator('body')).toHaveText(/^\s*Admin\s*Google でログイン\s*$/, { useInnerText: true });
  await expect(page.getByRole('link')).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
  await expect(page.getByText('見本データ')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'COMPASS' })).toHaveCount(0);
  expect(server.calls).toBe(0);
  expect(tags).toEqual([]);
  await enter(page);
  await expect(page.getByRole('heading', { name: 'COMPASS', exact: true })).toBeVisible();
  // Google is asked who it is and for no permission, so it has nothing to warn about.
  expect(await page.evaluate(() => Object.keys((window as any).__options).sort())).toEqual(['callback', 'client_id']);
});

test('every period is on the page at once, and switching asks GA4 for nothing', async ({ page }) => {
  const server = await openSignedIn(page);
  const [japan, world] = await Promise.all([expected('jp'), expected('all')]);
  const calls = server.calls;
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
  expect(server.calls).toBe(calls);
});

test('the pages people viewed are listed, most viewed first, and the rest on request', async ({ page }) => {
  const server = await openSignedIn(page);
  const numbers = (await expected('jp')).pages.compass;
  const calls = server.calls;
  const table = page.getByRole('table', { name: 'COMPASS' });
  const paths = table.getByRole('rowheader', { name: /^\// });
  const ranked = (period: (typeof periodIds)[number]) => rankPages(numbers, period).map(({ path }) => path);
  expect(numbers).toHaveLength(inventedPaths.length);
  await expect(paths).toHaveText(ranked('d30').slice(0, PAGE_ROWS));
  await table.getByRole('button', { name: `ほか${inventedPaths.length - PAGE_ROWS}ページ` }).press('Enter');
  await expect(paths).toHaveText(ranked('d30'));
  for (const id of periodIds) {
    await page.getByRole('radio', { name: periods[id].label, exact: true }).check();
    await expect(paths).toHaveText(ranked(id));
    for (const { path, people } of numbers) await expect(table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: path, exact: true }) })).toContainText(`${people[id]}人`);
  }
  const less = table.getByRole('button', { name: `上位${PAGE_ROWS}ページに戻す` });
  await expect(less).toHaveAttribute('aria-expanded', 'true');
  await less.click();
  await expect(paths).toHaveCount(PAGE_ROWS);
  expect(server.calls).toBe(calls);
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

test('the next visit opens with the last numbers and refreshes them by itself', async ({ page }) => {
  const server = await openSignedIn(page);
  const month = page.getByRole('group', { name: 'yuto-matsui.comの閲覧者' }).getByRole('button', { name: /^30日/ });
  const before = `30日${(await expected('jp')).sites.portfolio.visitors.people.d30}人`;
  await expect(month).toHaveText(before);
  const more: Visit[] = [...visits, ...Array.from({ length: 50 }, (_, index) => ({ ...visits[0], person: `new-${index}`, country: 'Japan' }))];
  let release = () => {};
  server.hold = new Promise(resolve => { release = resolve; });
  server.answer = from(more);
  await page.reload();
  await expect(month).toHaveText(before);
  // While the numbers are fetched the page says so, and never that it is done.
  await expect(page.getByRole('heading', { name: '更新中' })).toBeVisible();
  await expect(main(page).getByText(/時点の数字$/)).toBeVisible();
  await expect(page.getByRole('heading', { name: '更新完了' })).toHaveCount(0);
  release();
  await expect(month).toHaveText(`30日${(await expected('jp', more)).sites.portfolio.visitors.people.d30}人`);
  await expect(page.getByRole('heading', { name: '更新完了' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '更新中' })).toHaveCount(0);
});

test('a site without records is reported', async ({ page }) => {
  await openSignedIn(page, { answer: from(visits.filter(({ host }) => host !== 'compass-official.pages.dev')) });
  await expect(page.getByRole('heading', { name: '要確認' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Analytics', exact: true })).toContainText(/要確認COMPASS　記録なし.* 更新完了/);
});

test('the numbers go with the session: signing out and an ended session leave only the door', async ({ page }) => {
  const server = await openSignedIn(page);
  await page.evaluate(() => localStorage.setItem('admin-metrics-4-jp', '{}')); // left by an earlier version
  await main(page).getByRole('button', { name: 'ログアウト' }).click();
  await expectDoor(page);
  await expect.poll(() => server.session).toBe(false);
  await page.reload();
  await expectDoor(page);

  await enter(page);
  await expect.poll(() => savedKeys(page)).toBe(2);
  server.session = false;
  await page.reload();
  await expectDoor(page);
});

test('numbers that arrive after signing out are dropped', async ({ page }) => {
  const server = await openSignedIn(page);
  let release = () => {};
  server.hold = new Promise(resolve => { release = resolve; });
  await page.reload();
  await expect(main(page).getByText('更新中')).toBeVisible();
  await main(page).getByRole('button', { name: 'ログアウト' }).click();
  await expectDoor(page);
  release();
  await page.waitForTimeout(800);
  await expectDoor(page);
});

test('a failed refresh keeps the last numbers and can be repeated', async ({ page }) => {
  const server = await openSignedIn(page);
  server.answer = refusal(502, 'ga4_permission', '403 PERMISSION_DENIED');
  await page.reload();
  await expect(main(page).getByRole('alert')).toHaveText('GA4の閲覧権限なし403 PERMISSION_DENIED');
  await expect(page.getByRole('heading', { name: 'COMPASS', exact: true })).toBeVisible();
  server.answer = from(visits);
  await main(page).getByRole('button', { name: '更新' }).click();
  await expect(main(page).getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '更新完了' })).toBeVisible();
});

test('a failure before any number shows its reason, and can be repeated', async ({ page }) => {
  const server = await open(page, { answer: refusal(502, 'ga4_key', '400 invalid_grant') });
  await enter(page);
  await expect(main(page).getByRole('alert')).toHaveText('GA4の鍵が無効400 invalid_grant');
  server.answer = from(visits);
  await main(page).getByRole('button', { name: '更新' }).click();
  await expect(page.getByRole('heading', { name: 'COMPASS', exact: true })).toBeVisible();
});

test('a refused sign-in shows its reason and can be tried again', async ({ page }) => {
  const server = await open(page);
  server.signIn = refusal(403, 'not_allowed')([]);
  await enter(page);
  await expect(main(page).getByRole('alert')).toHaveText('許可されていないアカウント');
  server.signIn = null;
  await enter(page);
  await expect(page.getByRole('heading', { name: 'COMPASS', exact: true })).toBeVisible();
});

test('without Google\'s script the page says what is missing', async ({ page }) => {
  await page.route('**/admin/api', route => route.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"signed_out"}' }));
  await page.route('https://accounts.google.com/**', route => route.abort());
  await page.goto('/admin/');
  await expect(main(page).getByRole('alert')).toHaveText('接続エラーaccounts.google.com');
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
