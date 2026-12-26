// Shared by the admin page and functions/admin/api/metrics.ts. Keep this file free of
// browser and Workers APIs.

export const ADMIN_METRICS_ENDPOINT = "/admin/api/metrics";
/** GA4 property "Yuto Matsui Web", which the three sites share. Not a secret. */
export const GA4_PROPERTY_ID = "543532575";
/** Owner, automation and missing events were corrected in production on this day. */
export const MEASUREMENT_FIXED_ON = "2026-12-26";
export const WEEKS_SHOWN = 12;
/** Longest look back for the last recorded day. */
export const LAST_RECORD_DAYS = 90;

export const periodOptions = [28, 90] as const;
export const countryOptions = ["jp", "all"] as const;
export type PeriodDays = (typeof periodOptions)[number];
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
      { id: "demo-open", stage: "interest", label: "デモ閲覧", event: "page_view", path: "/demo" },
      // The LP's buttons into the demo send the same event from "/".
      { id: "demo-use", stage: "interest", label: "デモ操作", event: "demo_step_click", path: "/demo" },
      { id: "store", stage: "action", label: "Microsoft Store", event: "store_click" },
      { id: "download", stage: "action", label: "ダウンロード", event: "download_click" },
      { id: "consult", stage: "action", label: "導入相談", event: "consult_click" }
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
      { id: "library", stage: "action", label: "ライブラリ登録ボタン", event: "fsl_cta_click", since: NEW_EVENTS },
      { id: "join", stage: "action", label: "参加登録", event: "community_join_submit", since: NEW_EVENTS },
      { id: "contact", stage: "action", label: "問い合わせ", event: "contact_submit", since: NEW_EVENTS }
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

/** Everyone who viewed a page; the denominator of every share. */
export const visitors: Trigger = { id: "visitors", stage: "read", label: "閲覧者", event: "page_view" };

export type DateRange = { start: string; end: string };
export type TriggerMetrics = {
  people: number;
  /** Null when the event could not be recorded for the whole previous period. */
  previousPeople: number | null;
  /** People per complete week, oldest first; null for weeks before the event existed. */
  weeks: (number | null)[];
  /** Last day with a record from Japan, or null when there is none in 90 days. */
  lastRecorded: string | null;
};
export type AdminMetrics = {
  today: string;
  days: PeriodDays;
  country: CountryScope;
  current: DateRange;
  previous: DateRange;
  /** Mondays, oldest first. */
  weekStarts: string[];
  /** GA4 withheld rows to protect small groups, so numbers may be low. */
  thresholded: boolean;
  sites: Record<Site["id"], Record<string, TriggerMetrics>>;
  attributes: Record<Site["id"], Record<Attribute, AttributeRows>>;
  /** Accepted inquiries in the history against GA4's count; null when the history was unreadable. */
  inquiries: { range: DateRange | null; accepted: number; recorded: number } | null;
};
export type AdminMetricsError = "signed_out" | "access_configuration" | "ga4_configuration" | "ga4_permission" | "ga4_disabled" | "ga4_busy" | "ga4";

// Calendar days are "YYYY-MM-DD" strings, compared as text.
const DAY_MS = 86_400_000;
const toDay = (time: number) => new Date(time).toISOString().slice(0, 10);
export const addDays = (day: string, count: number) => toDay(Date.parse(day) + count * DAY_MS);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
export const todayInTokyo = (now: Date) => toDay(now.getTime() + 9 * 3_600_000);

/** Whole days up to yesterday; GA4 has not finished counting today. */
export function periodsFor(today: string, days: PeriodDays): { current: DateRange; previous: DateRange } {
  return {
    current: { start: addDays(today, -days), end: addDays(today, -1) },
    previous: { start: addDays(today, -2 * days), end: addDays(today, -days - 1) }
  };
}

/** The Mondays of the last complete weeks, oldest first. */
export function weekStartsFor(today: string): string[] {
  const sinceMonday = (new Date(today).getUTCDay() + 6) % 7;
  const thisMonday = addDays(today, -sinceMonday);
  return Array.from({ length: WEEKS_SHOWN }, (_, index) => addDays(thisMonday, (index - WEEKS_SHOWN) * 7));
}

/** GA4's isoYearIsoWeek value for the week that starts on this Monday, such as "202653". */
export function isoWeekKey(monday: string) {
  const year = addDays(monday, 3).slice(0, 4);
  // 4 January is always in week 1.
  const inFirstWeek = `${year}-01-04`;
  const firstMonday = addDays(inFirstWeek, -((new Date(inFirstWeek).getUTCDay() + 6) % 7));
  return year + String(daysBetween(firstMonday, monday) / 7 + 1).padStart(2, "0");
}

export type Warning = { id: string; text: string };

const shortDay = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;

/** What the owner should look into. An empty list means that records are arriving. */
export function warningsFor(metrics: AdminMetrics): Warning[] {
  const warnings: Warning[] = [];
  for (const site of sites) {
    const last = metrics.sites[site.id][visitors.id].lastRecorded;
    if (last && daysBetween(last, metrics.today) < site.silentAfterDays) continue;
    warnings.push({
      id: site.id,
      text: last
        ? `${site.name}　${shortDay(last)}から記録なし（${daysBetween(last, metrics.today)}日）`
        : `${site.name}　${LAST_RECORD_DAYS}日以上 記録なし`
    });
  }
  const { inquiries } = metrics;
  if (inquiries && inquiries.accepted > 0 && inquiries.recorded === 0) {
    warnings.push({
      id: "inquiries",
      text: `問い合わせ　受付${inquiries.accepted}件 / GA4 0件（${shortDay(inquiries.range!.start)}〜${shortDay(inquiries.range!.end)}）`
    });
  }
  return warnings;
}
