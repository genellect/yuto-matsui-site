import { addDays, attributes, daysBetween, periodIds, periods, sites, todayInTokyo, visitors, type AdminMetrics, type Attribute, type Period, type Site, type TriggerMetrics } from "./metrics.ts";

// Invented numbers for Preview and browser tests. Production builds never include them
// (src/app/(admin)/admin/page.tsx), and the page labels them wherever they appear.
const perMonth: Record<string, number> = {
  "portfolio visitors": 120, "portfolio scroll": 64, "portfolio cytellect": 14, "portfolio topos": 6, "portfolio contact": 2, "portfolio github": 18, "portfolio instagram": 11, "portfolio articles": 8,
  "cytellect visitors": 32, "cytellect scroll": 12, "cytellect demo-use": 5, "cytellect demo-guide": 2, "cytellect demo-download": 2, "cytellect example": 11, "cytellect download-section": 7, "cytellect install-guide": 4, "cytellect guide": 6, "cytellect store": 3, "cytellect download": 2, "cytellect consult": 0, "cytellect contact": 1
};
const pagesPerMonth: Record<Site["id"], Record<string, number>> = {
  portfolio: { "/": 98, "/en/": 21, "/contact/": 9 },
  cytellect: { "/": 27, "/demo": 9, "/download": 6, "/plan": 3 }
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
  // A period has at least the people of its busiest day and at most those of all its days, and a day the visitors of its busiest row.
  const metrics = (month: number, since?: string, daily = dailyOf(month, since)): TriggerMetrics => {
    const among = (days: (number | null)[], value: number) => {
      const counts = days.map((day) => day ?? 0);
      return Math.min(counts.reduce((sum, day) => sum + day, 0), Math.max(value, ...counts));
    };
    return {
      daily,
      people: each((period) => among(daily.slice(-(periods[period].days ?? length)), people(month, period))),
      previous: each((period) => {
        const { days } = periods[period];
        return days === null || (since && addDays(today, -2 * days) < since) ? null : among(daily.slice(-2 * days, -days), Math.round(people(month, period) * (days === 7 ? 0.85 : 0.82)));
      })
    };
  };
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
