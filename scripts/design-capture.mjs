// Captures the pages section by section for a design review, and measures what the eye and axe miss:
// contrast against the pixels actually behind the text, text sizes, touch targets and overflow.
// It reads pages only (GET, analytics blocked) and reports; it never fails on a finding.
//
//   npm run design:capture -- [origin] [directory] [--routes=/,/en/] [--sizes=390x844,1280x720] [--scale=1]
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { pages as sitePages } from '../src/pages.ts';

const flags = Object.fromEntries(process.argv.slice(2).filter((arg) => arg.startsWith('--')).map((arg) => arg.slice(2).split('=')));
const [origin = 'http://127.0.0.1:8798', directory = 'design-review'] = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const routes = flags.routes?.split(',') ?? sitePages.filter((page) => page.audience === 'public').map((page) => page.path);
const sizes = (flags.sizes ?? '390x844,1280x720').split(',').map((size) => size.split('x').map(Number));
const scale = Number(flags.scale ?? 1);
const HEADER = 72;
const MAX_SHOTS_PER_SECTION = 4;

const linear = (value) => (value /= 255) <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
const luminance = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

/** Visible text in the viewport with the style that decides whether it can be read. */
function readText(header) {
  const found = [];
  for (const element of document.querySelectorAll('body *')) {
    const nodes = [...element.childNodes].filter((node) => node.nodeType === 3 && node.textContent.trim());
    if (!nodes.length) continue;
    // Every line counts on its own: a wrapped text can start above the viewport or cross a photo.
    const lines = nodes.flatMap((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return [...range.getClientRects()];
    }).filter((box) => {
      if (box.width < 2 || box.height < 2 || box.top < header || box.bottom > innerHeight || box.left < 0 || box.right > innerWidth) return false;
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return top && (element.contains(top) || top.contains(element));
    });
    if (!lines.length) continue;
    const style = getComputedStyle(element);
    const color = style.color.match(/^rgba?\(([^)]+)\)$/)?.[1].split(/[\s,/]+/).map(Number);
    let opacity = 1;
    for (let node = element; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
    // Text painted by a gradient has no single colour to compare.
    if (!color || color[3] === 0 || opacity === 0 || style.backgroundClip === 'text' || style.visibility !== 'visible') continue;
    let owner = element.closest('section, footer, header');
    while (owner?.parentElement?.closest('section')) owner = owner.parentElement.closest('section');
    found.push({
      section: owner ? owner.id || owner.getAttribute('aria-labelledby') || owner.tagName.toLowerCase() : 'page',
      text: nodes.map((node) => node.textContent.trim()).join(' ').slice(0, 40),
      name: `${element.tagName.toLowerCase()}.${(element.getAttribute('class') ?? '').split(' ')[0].replace(/__[\w-]{5}$/, '')}`,
      size: parseFloat(style.fontSize), weight: Number(style.fontWeight), color, opacity,
      lines: lines.map((box) => ({ x: box.x, y: box.y, width: box.width, height: box.height })),
    });
  }
  return found;
}

/** Links and buttons narrower or lower than 44px; links inside a sentence are exempt. */
function readTargets() {
  return [...document.querySelectorAll('a[href], button, summary, input:not([type=hidden]), select, textarea')].flatMap((element) => {
    const box = element.getBoundingClientRect();
    if (box.width < 2 || box.height < 2 || getComputedStyle(element).visibility !== 'visible') return [];
    if (element.closest('p') && getComputedStyle(element).display === 'inline') return [];
    if (box.width >= 44 && box.height >= 44) return [];
    return [{ name: (element.getAttribute('aria-label') ?? element.textContent).trim().slice(0, 40), width: Math.round(box.width), height: Math.round(box.height) }];
  });
}

/**
 * The lowest contrast along the text. The background is averaged over cells about one character
 * wide, so a bright patch behind a few letters is not hidden by the rest of the line.
 */
function lowestContrast(item, image) {
  const alpha = (item.color[3] ?? 1) * item.opacity;
  let lowest = Infinity;
  for (const line of item.lines) {
    const cells = Math.max(1, Math.round(line.width / item.size));
    const top = Math.floor(line.y * scale), bottom = Math.min(image.height, Math.ceil((line.y + line.height) * scale));
    for (let cell = 0; cell < cells; cell++) {
      const left = Math.floor((line.x + (line.width * cell) / cells) * scale);
      const right = Math.min(image.width, Math.ceil((line.x + (line.width * (cell + 1)) / cells) * scale));
      const sum = [0, 0, 0];
      for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) for (let channel = 0; channel < 3; channel++) sum[channel] += image.data[(y * image.width + x) * 4 + channel];
      const count = (bottom - top) * (right - left);
      if (count <= 0) continue;
      const background = sum.map((value) => value / count);
      const text = item.color.slice(0, 3).map((value, channel) => value * alpha + background[channel] * (1 - alpha));
      lowest = Math.min(lowest, contrast(text, background));
    }
  }
  return lowest;
}

async function capture(browser, route, [width, height]) {
  const page = await browser.newPage({
    viewport: { width, height }, deviceScaleFactor: scale, isMobile: width < 700, hasTouch: width < 700,
    locale: route.startsWith('/en') ? 'en-US' : 'ja-JP', timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce', serviceWorkers: 'block',
  });
  await page.route('**/*', (request) => (request.request().method() === 'GET' && new URL(request.request().url()).origin === new URL(origin).origin ? request.continue() : request.abort()));
  const response = await page.goto(new URL(route, origin).href, { waitUntil: 'load' });
  if (!response?.ok()) throw new Error(`${route}: ${response?.status()}`);
  await page.evaluate(() => document.fonts.ready);
  const jump = (y) => page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), y);

  // One pass so that everything revealed or loaded on scroll is in its final state.
  const full = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < full; y += height * 0.7) { await jump(y); await page.waitForTimeout(100); }

  const sections = await page.evaluate(() => {
    const all = [...document.querySelectorAll('main section, footer')].filter((element) => element.offsetHeight && !element.parentElement.closest('section'));
    const list = all.length ? all : [document.body];
    return list.map((element) => ({ id: element.id || element.getAttribute('aria-labelledby') || element.tagName.toLowerCase(), top: element.getBoundingClientRect().top + scrollY, height: element.offsetHeight }));
  });
  const page_ = (route.replace(/\W+/g, '') || 'ja');
  const images = [], low = new Map(), fontSizes = {};
  for (const [index, section] of sections.entries()) {
    const step = height - HEADER;
    const shots = Math.max(1, Math.ceil((section.height - 80) / step));
    for (let part = 0; part < shots; part++) {
      await jump(Math.max(0, section.top + part * step - (index ? HEADER : 0)));
      await page.waitForTimeout(250);
      if (part < MAX_SHOTS_PER_SECTION) {
        const file = `${page_}-${width}x${height}-${String(index).padStart(2, '0')}-${section.id}-${part}.png`;
        await page.screenshot({ path: `${directory}/${file}` });
        images.push(file);
      }
      const texts = await page.evaluate(readText, index ? HEADER : 0);
      const hide = await page.addStyleTag({ content: '*,*::before,*::after{color:transparent!important;transition:none!important;text-shadow:none!important}' });
      const image = PNG.sync.read(await page.screenshot());
      await hide.evaluate((element) => element.remove());
      for (const item of texts) {
        fontSizes[item.size] = (fontSizes[item.size] ?? 0) + 1;
        const ratio = lowestContrast(item, image);
        const large = item.size >= 24 || (item.size >= 18.66 && item.weight >= 700);
        const key = `${item.name}|${item.text}`;
        if (ratio < (large ? 3 : 4.5) && !(low.get(key)?.contrast <= ratio)) {
          low.set(key, { section: item.section, text: item.text, element: item.name, size: item.size, contrast: Number(ratio.toFixed(2)), required: large ? 3 : 4.5 });
        }
      }
    }
  }
  await jump(0);
  const result = {
    route, viewport: `${width}x${height}`,
    overflow: await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
    sections: sections.map(({ id, top, height: tall }) => ({ id, startsAtScreen: Number((top / height).toFixed(1)), height: tall })),
    lowContrast: [...low.values()].sort((a, b) => a.contrast - b.contrast),
    smallTargets: await page.evaluate(readTargets),
    fontSizes: Object.entries(fontSizes).map(([size, uses]) => ({ size: Number(size), uses })).sort((a, b) => a.size - b.size),
    images,
  };
  await page.close();
  return result;
}

await mkdir(directory, { recursive: true });
// CHROMIUM_PATH points at an installed Chromium where the pinned one cannot be downloaded.
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu', '--disable-gpu-compositing', '--force-color-profile=srgb'] });
const jobs = routes.flatMap((route) => sizes.map((size) => [route, size]));
const pages = [];
try {
  // Two pages at a time: the 3D scenes are drawn in software.
  await Promise.all([0, 1].map(async () => { for (let job; (job = jobs.shift());) pages.push(await capture(browser, ...job)); }));
} finally { await browser.close(); }
pages.sort((a, b) => routes.indexOf(a.route) - routes.indexOf(b.route) || parseInt(a.viewport) - parseInt(b.viewport));
await writeFile(`${directory}/report.json`, JSON.stringify({ observedAt: new Date().toISOString(), origin, pages }, null, 2) + '\n');
for (const page of pages) {
  console.log(`\n${page.route} ${page.viewport}: ${page.images.length} images, overflow ${page.overflow}px, ${page.fontSizes.length} text sizes, ${page.smallTargets.length} targets under 44px`);
  for (const item of page.lowContrast) console.log(`  ${item.contrast} (needs ${item.required})  ${item.size}px  ${item.section}  ${item.element}  "${item.text}"`);
}
console.log(`\nWrote ${directory}/report.json`);
