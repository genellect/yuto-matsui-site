import { test, expect } from '../support/responsive-fixture';
import { readPosts } from '../../src/blog/posts';
import { previewPages } from '../../src/preview';

// The blog exists only in Preview builds (src/preview.ts); CI builds the browser tests that way.
test.skip(!previewPages, 'built without PREVIEW_PAGES=1');

const posts = readPosts();

for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
  test(`${viewport.width}px: the filter shows one category at a time, by pointer and keyboard`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/blog/');
    const visible = page.locator('main a[href^="/blog/"]:visible');
    await expect(visible).toHaveCount(posts.length);
    await page.getByText('日々', { exact: true }).first().click();
    await expect(visible).toHaveCount(posts.filter(({ category }) => category.key === 'life').length);
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('radio', { name: '考え方' })).toBeChecked();
    await expect(visible).toHaveCount(posts.filter(({ category }) => category.key === 'ideas').length);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  });
}

test('the newest article opens from the index with its cover and working contents links', async ({ page }) => {
  await page.goto('/blog/');
  await page.locator('main a[href^="/blog/"]').first().click();
  await expect(page).toHaveURL(new RegExp(`/blog/${posts[0].slug}/$`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(posts[0].title);
  expect(await page.locator('article > img').evaluate((image: HTMLImageElement) => image.decode().then(() => image.naturalWidth))).toBeGreaterThan(1000);
  for (const link of await page.getByRole('navigation', { name: '目次' }).getByRole('link').all()) {
    await expect(page.locator((await link.getAttribute('href'))!)).toHaveText((await link.textContent())!);
  }
});

test('no visitor page links to the blog', async ({ page }) => {
  for (const path of ['/', '/en/', '/contact/']) {
    await page.goto(path);
    await expect(page.locator('a[href*="/blog"]')).toHaveCount(0);
  }
});
