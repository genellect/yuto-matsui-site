import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { access } from 'node:fs/promises';
import { parsePost, readPosts } from '../src/blog/posts.ts';

const source = (change: Record<string, string | undefined> = {}) => {
  const fields = { title: '見出し', date: '2026-12-20', category: '技術', summary: '要約', coverAlt: '説明', ...change };
  return `---\n${Object.entries(fields).filter(([, value]) => value).map(([key, value]) => `${key}: ${value}`).join('\n')}\n---\n本文\n`;
};

test('an article is read, and each mistake names the article', () => {
  const post = parsePost('s3-site', source({ title: 'S3: 公開しない' }));
  assert.deepEqual([post.title, post.category.key, post.body], ['S3: 公開しない', 'tech', '本文\n']);
  const fails = (change: Record<string, string | undefined>, reason: RegExp, slug = 's3-site') => assert.throws(() => parsePost(slug, source(change)), reason);
  fails({ summary: undefined }, /s3-site: summary is missing/);
  fails({ date: '2026-02-30' }, /is not a day/);
  fails({ category: 'その他' }, /unknown category/);
  fails({ tags: 'AWS' }, /unexpected field "tags"/);
  fails({}, /lower-case words/, 'S3_Site');
  assert.throws(() => parsePost('s3-site', '本文'), /front matter is missing/);
});

test('every committed article is valid, has a cover and is listed newest first', async () => {
  const posts = readPosts();
  assert(posts.length > 0);
  assert.deepEqual(posts.map(({ date }) => date), posts.map(({ date }) => date).sort().reverse());
  for (const { slug } of posts) await access(new URL(`../src/content/blog/${slug}/cover.webp`, import.meta.url));
});

test('the blog is listed in Preview and never in production', () => {
  const count = (env: Record<string, string>) => Number(execFileSync(process.execPath, ['--input-type=module', '-e',
    `import { pages } from ${JSON.stringify(new URL('../src/pages.ts', import.meta.url).href)}; console.log(pages.filter(({ path }) => path.startsWith('/blog/')).length)`],
  { env: { NODE_ENV: 'test', PATH: process.env.PATH, ...env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  const all = readPosts().length + 1;
  assert.equal(count({}), 0);
  assert.equal(count({ CF_PAGES_BRANCH: 'main' }), 0);
  assert.equal(count({ CF_PAGES_BRANCH: 'main', PREVIEW_PAGES: '1' }), 0);
  assert.equal(count({ CF_PAGES_BRANCH: 'feature' }), all);
  assert.equal(count({ PREVIEW_PAGES: '1' }), all);
});
