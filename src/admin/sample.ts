import { addDays, attributes, daysBetween, periodIds, periods, sites, todayInTokyo, visitors, type AdminMetrics, type Attribute, type Period, type Site, type TriggerMetrics } from "./metrics";

// Invented numbers for Preview and browser tests. Production builds never include them
// (src/app/(admin)/admin/page.tsx), and the page labels them wherever they appear.
const perMonth: Record<string, number> = {
  "portfolio visitors": 120, "portfolio scroll": 64, "portfolio cytellect": 14, "portfolio topos": 6, "portfolio contact": 2, "portfolio github": 18, "portfolio instagram": 11, "portfolio articles": 8,
  "cytellect visitors": 32, "cytellect scroll": 12, "cytellect demo-open": 9, "cytellect demo-use": 5, "cytellect demo-guide": 2, "cytellect demo-download": 2, "cytellect example": 11, "cytellect download-section": 7, "cytellect install-guide": 4, "cytellect guide": 6, "cytellect store": 3, "cytellect download": 2, "cytellect consult": 0, "cytellect contact": 1,
  "compass visitors": 24, "compass scroll": 10, "compass demo": 3, "compass interactive-join": 1, "compass film": 2, "compass essentials": 1, "compass library": 4, "compass join": 1, "compass contact": 0, "compass github": 2, "compass protopedia": 1
};
const pagesPerMonth: Record<Site["id"], Record<string, number>> = {
  portfolio: { "/": 98, "/en/": 21, "/contact/": 9 },
  cytellect: { "/": 27, "/demo": 9, "/download": 6, "/plan": 3 },
  compass: { "/": 15, "/INTRO_Interactive/": 9, "/future-strategy-library/": 7, "/messages/": 3, "/contact/": 2, "/community/join/": 2, "/INTRO_Interactive/developers/": 2, "/INTRO_Interactive/developers/archive/2026-08/": 1 }
};
const shares: Record<Attribute, [string, number][]> = {
  region: [["Tokyo", 0.42], ["Kanagawa", 0.16], ["Chiba", 0.1], ["Osaka", 0.08], ["Hokkaido", 0.06]],
  source: [["(direct)", 0.55], ["google", 0.2], ["ig", 0.14], ["bing", 0.05], ["github.com", 0.03]],
  device: [["desktop", 0.56], ["mobile", 0.41], ["tablet", 0.04]],
  visit: [["new", 0.86], ["returning", 0.19]],
  language: [["Japanese", 0.8], ["English", 0.12], ["Chinese", 0.08]]
};
const each = <Value>(read: (period: Period) => Value) => Object.fromEntries(periodIds.map((period) => [period, read(period)])) as Record<Period, Value>;

export function sampleMetrics(now: Date): AdminMetrics {
  const today = todayInTokyo(now);
  const firstDay = "2026-08-28";
  const length = daysBetween(firstDay, today);
  const people = (month: number, period: Period) => Math.round(month * ((periods[period].days ?? length) / 30) ** 0.86);
  // Few people come on single days, many on every other.
  const onDay = (month: number, index: number, ago: number) => month >= 10
    ? Math.max(ago === 0 ? 1 : 0, Math.floor((month / 30) * (0.5 + ((index * 5) % 7) / 6) + ((index * 3 + month) % 5) / 5))
    : month > 0 && ago % Math.round(30 / month) === 1 + (month % 3) ? 1 : 0;
  const dailyOf = (month: number, since?: string) =>
    Array.from({ length }, (_, index) => (since && addDays(firstDay, index) < since ? null : onDay(month, index, length - 1 - index)));
  // A period has at least the people of its busiest day, and a day the visitors of its busiest row.
  const metrics = (month: number, since?: string, daily = dailyOf(month, since)): TriggerMetrics => ({
    daily,
    people: each((period) => Math.max(people(month, period), ...daily.slice(-(periods[period].days ?? length)).map((value) => value ?? 0))),
    previous: each((period) => {
      const { days } = periods[period];
      return days === null || (since && addDays(today, -2 * days) < since) ? null : Math.round(people(month, period) * (days === 7 ? 1.15 : 0.82));
    })
  });
  const visitorsOf = (site: Site) => {
    const month = perMonth[`${site.id} ${visitors.id}`];
    const rows = [dailyOf(month), ...Object.values(pagesPerMonth[site.id]).map((value) => dailyOf(value)), ...site.triggers.map(({ id, since }) => dailyOf(perMonth[`${site.id} ${id}`], since))];
    return metrics(month, undefined, rows[0].map((_, index) => Math.max(...rows.map((row) => row[index] ?? 0))));
  };
  return {
    today, country: "jp", firstDay, thresholded: false,
    sites: Object.fromEntries(sites.map((site) => [site.id, { [visitors.id]: visitorsOf(site), ...Object.fromEntries(site.triggers.map(({ id, since }) => [id, metrics(perMonth[`${site.id} ${id}`], since)])) }])) as AdminMetrics["sites"],
    pages: Object.fromEntries(sites.map(({ id }) => [id, Object.entries(pagesPerMonth[id]).map(([path, month]) => ({ path, ...metrics(month) }))])) as AdminMetrics["pages"],
    attributes: Object.fromEntries(sites.map(({ id }) => [id, Object.fromEntries((Object.keys(attributes) as Attribute[]).map((attribute) => [attribute, each((period) => shares[attribute]
      .map(([value, share]) => ({ value, people: Math.round(people(perMonth[`${id} ${visitors.id}`], period) * share) })).filter((row) => row.people > 0))]))])) as AdminMetrics["attributes"]
  };
}
