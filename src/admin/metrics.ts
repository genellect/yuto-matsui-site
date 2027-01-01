// What the admin page counts and how its days are cut. Free of browser APIs.

/** GA4 property "Yuto Matsui Web", which the three sites share. Not a secret. */
export const GA4_PROPERTY_ID = "543532575";
/** Owner, automation and missing events were corrected in production on this day. */
export const MEASUREMENT_FIXED_ON = "2026-12-26";
/** Before any data; "all" starts at the first day that has some. */
export const EARLIEST_DAY = "2020-01-01";

/** Every answer carries all of these, so switching between them needs no request. */
export const periods = { d1: { label: "1日", days: 1 }, d7: { label: "7日", days: 7 }, d30: { label: "30日", days: 30 }, d90: { label: "90日", days: 90 }, all: { label: "全期間", days: null } } as const;
export type Period = keyof typeof periods;
export const periodIds = Object.keys(periods) as Period[];
export const countryOptions = ["jp", "all"] as const;
export type CountryScope = (typeof countryOptions)[number];

export const stages = { read: "読んだ", interest: "興味を持った", action: "行動した", other: "その他" } as const;
export type Stage = keyof typeof stages;

export type Trigger = {
  id: string;
  stage: Stage;
  label: string;
  event: string;
  /** Exact page path, where the same event name means different things on different pages. */
  path?: string;
  /** Beginnings of the link URL. GA4 keeps only the first 100 characters of a link. */
  links?: readonly string[];
  /** First day the event could be recorded. Earlier days are "not measured", not zero. */
  since?: string;
};

export type Site = {
  id: "portfolio" | "cytellect" | "compass";
  name: string;
  origin: string;
  hosts: readonly string[];
  /**
   * Days since the last page view after which the site is reported as silent. Set above the
   * longest gap seen between 2026-11-28 and 12-25 (0, 2 and 7 days) plus GA4's processing delay.
   */
  silentAfterDays: number;
  triggers: readonly Trigger[];
};

const NEW_EVENTS = MEASUREMENT_FIXED_ON;

export const sites: readonly Site[] = [
  {
    id: "portfolio",
    name: "yuto-matsui.com",
    origin: "https://yuto-matsui.com",
    hosts: ["yuto-matsui.com"],
    silentAfterDays: 3,
    triggers: [
      { id: "scroll", stage: "read", label: "90%スクロール", event: "scroll" },
      { id: "cytellect", stage: "interest", label: "Cytellect", event: "click", links: ["https://cytellect.vercel.app", "https://cytellect.app"] },
      { id: "topos", stage: "interest", label: "Topos", event: "click", links: ["https://web--devfest2026-t167."] },
      { id: "contact", stage: "action", label: "問い合わせ", event: "contact_submit", since: NEW_EVENTS },
      { id: "github", stage: "other", label: "GitHub", event: "click", links: ["https://github.com/genellect"] },
      { id: "instagram", stage: "other", label: "Instagram", event: "click", links: ["https://www.instagram.com/n.m.w.314"] },
      { id: "articles", stage: "other", label: "掲載記事", event: "click", links: ["https://mainichi.jp/", "https://www.army.mil/"] }
    ]
  },
  {
    id: "cytellect",
    name: "Cytellect",
    origin: "https://cytellect.app",
    // The site moved from the second host on 2026-10-29.
    hosts: ["cytellect.app", "cytellect.vercel.app"],
    silentAfterDays: 7,
    triggers: [
      { id: "scroll", stage: "read", label: "LP 90%スクロール", event: "scroll", path: "/", since: NEW_EVENTS },
      { id: "example", stage: "interest", label: "デモへのボタン", event: "example_click" },
      { id: "demo-open", stage: "interest", label: "デモ閲覧", event: "page_view", path: "/demo" },
      // The LP's buttons into the demo send the same event from "/".
      { id: "demo-use", stage: "interest", label: "デモ操作", event: "demo_step_click", path: "/demo" },
      { id: "demo-guide", stage: "interest", label: "デモの使い方", event: "demo_guide_click", since: "2026-10-27" },
      { id: "demo-download", stage: "interest", label: "デモからダウンロードへ", event: "demo_download_click", since: "2026-10-23" },
      { id: "download-section", stage: "interest", label: "ダウンロード欄へ", event: "download_section_click" },
      { id: "install-guide", stage: "interest", label: "導入ガイド", event: "install_guide_click", since: "2026-10-31" },
      { id: "guide", stage: "interest", label: "ガイド", event: "guide_click" },
      { id: "store", stage: "action", label: "Microsoft Store", event: "store_click" },
      { id: "download", stage: "action", label: "ダウンロード", event: "download_click" },
      { id: "consult", stage: "action", label: "導入相談", event: "consult_click" },
      { id: "contact", stage: "action", label: "問い合わせへのリンク", event: "contact_click", since: "2026-10-31" }
    ]
  },
  {
    id: "compass",
    name: "COMPASS",
    origin: "https://compass-official.pages.dev",
    hosts: ["compass-official.pages.dev"],
    silentAfterDays: 14,
    triggers: [
      { id: "scroll", stage: "read", label: "90%スクロール", event: "scroll" },
      { id: "demo", stage: "interest", label: "Interactive デモ", event: "click", links: ["https://compass-interactive.pages.dev/demo"] },
      { id: "interactive-join", stage: "interest", label: "Interactive 参加ページ", event: "click", links: ["https://compass-interactive.pages.dev/join"] },
      { id: "film", stage: "interest", label: "紹介動画（YouTube）", event: "click", links: ["https://www.youtube.com/watch"] },
      { id: "library", stage: "action", label: "ライブラリ登録ボタン", event: "fsl_cta_click", since: NEW_EVENTS },
      { id: "essentials", stage: "action", label: "Essentials 申請フォーム", event: "click", links: ["https://forms.gle/sW49M329Dcets8ga9"] },
      { id: "join", stage: "action", label: "参加登録", event: "community_join_submit", since: NEW_EVENTS },
      { id: "contact", stage: "action", label: "問い合わせ", event: "contact_submit", since: NEW_EVENTS },
      { id: "github", stage: "other", label: "GitHub", event: "click", links: ["https://github.com/genellect"] },
      { id: "protopedia", stage: "other", label: "ProtoPedia", event: "click", links: ["https://protopedia.net/"] }
    ]
  }
];

/**
 * Who the visitors are. Age and gender are left out: GA4 knew them for 11 of 904 people
 * (2026-11-28 to 12-25). "region" becomes the country when every country is counted.
 */
export const attributes = {
  region: { label: "地域", dimension: "region" },
  source: { label: "流入元", dimension: "sessionSource" },
  device: { label: "端末", dimension: "deviceCategory" },
  visit: { label: "新規・再訪", dimension: "newVsReturning" },
  language: { label: "言語", dimension: "language" }
} as const;
export type Attribute = keyof typeof attributes;
export const ATTRIBUTE_ROWS = 5;
/** The most common values, largest first. One person can appear under several. */
export type AttributeRows = { value: string; people: number }[];

/** Pages shown before the rest is asked for. */
export const PAGE_ROWS = 5;

/** Everyone who viewed a page; the denominator of every share. */
export const visitors: Trigger = { id: "visitors", stage: "read", label: "閲覧者", event: "page_view" };

export type DateRange = { start: string; end: string };
export type TriggerMetrics = {
  people: Record<Period, number>;
  /** Null when there is no previous period, or the event could not be recorded for all of it. */
  previous: Record<Period, number | null>;
  /** People on each day from firstDay to yesterday; null for days before the event existed. */
  daily: (number | null)[];
};
/** The people who viewed one page. Someone who viewed two pages is in both. */
export type PageMetrics = TriggerMetrics & { path: string };
export type AdminMetrics = {
  today: string;
  country: CountryScope;
  /** First day with a record on any of the sites. */
  firstDay: string;
  /** GA4 withheld rows to protect small groups, so numbers may be low. */
  thresholded: boolean;
  sites: Record<Site["id"], Record<string, TriggerMetrics>>;
  /** Every page with a record, as GA4 names it: no list of pages has to be kept here. */
  pages: Record<Site["id"], PageMetrics[]>;
  attributes: Record<Site["id"], Record<Attribute, Record<Period, AttributeRows>>>;
};

/** Most viewed in the period first. Pages nobody viewed in it stay, so that switching moves nothing below. */
export const rankPages = (pages: readonly PageMetrics[], period: Period) =>
  [...pages].sort((a, b) => b.people[period] - a.people[period] || b.people.all - a.people.all || a.path.localeCompare(b.path));

// Calendar days are "YYYY-MM-DD" strings, compared as text.
const DAY_MS = 86_400_000;
const toDay = (time: number) => new Date(time).toISOString().slice(0, 10);
export const addDays = (day: string, count: number) => toDay(Date.parse(day) + count * DAY_MS);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
export const todayInTokyo = (now: Date) => toDay(now.getTime() + 9 * 3_600_000);

/** Whole days up to yesterday; GA4 has not finished counting today. */
export function rangeOf(period: Period, today: string, firstDay = EARLIEST_DAY): { current: DateRange; previous: DateRange | null } {
  const { days } = periods[period];
  const end = addDays(today, -1);
  if (days === null) return { current: { start: firstDay, end }, previous: null };
  return {
    current: { start: addDays(today, -days), end },
    previous: { start: addDays(today, -2 * days), end: addDays(today, -days - 1) }
  };
}

/** Last day with a record, or null when there is none. */
export function lastRecorded({ daily }: TriggerMetrics, firstDay: string) {
  let index = daily.length - 1;
  while (index >= 0 && !daily[index]) index -= 1;
  return index < 0 ? null : addDays(firstDay, index);
}

export type Warning = { id: string; text: string };

const shortDay = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;

/** What the owner should look into, from the numbers for Japan. An empty list means that records are arriving. */
export function warningsFor(metrics: AdminMetrics): Warning[] {
  const warnings: Warning[] = [];
  for (const site of sites) {
    const last = lastRecorded(metrics.sites[site.id][visitors.id], metrics.firstDay);
    if (last && daysBetween(last, metrics.today) < site.silentAfterDays) continue;
    warnings.push({
      id: site.id,
      text: last
        ? `${site.name}　${shortDay(last)}から記録なし（${daysBetween(last, metrics.today)}日）`
        : `${site.name}　記録なし`
    });
  }
  return warnings;
}
