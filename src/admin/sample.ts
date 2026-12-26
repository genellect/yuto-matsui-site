import { addDays, periodsFor, sites, todayInTokyo, visitors, weekStartsFor, type AdminMetrics, type TriggerMetrics } from "./metrics";

// Invented numbers for Preview and browser tests. Production builds never include them
// (src/app/(admin)/admin/page.tsx), and the page labels them wherever they appear.
const people: Record<string, [current: number, previous: number]> = {
  "portfolio visitors": [120, 96], "portfolio scroll": [64, 49], "portfolio cytellect": [14, 9], "portfolio topos": [6, 7],
  "portfolio contact": [2, 0], "portfolio github": [18, 15], "portfolio instagram": [11, 11], "portfolio articles": [8, 3],
  "cytellect visitors": [32, 27], "cytellect scroll": [12, 0], "cytellect demo-open": [9, 6], "cytellect demo-use": [5, 4],
  "cytellect store": [3, 1], "cytellect download": [2, 2], "cytellect consult": [0, 1],
  "compass visitors": [24, 31], "compass scroll": [10, 14], "compass demo": [3, 2], "compass library": [4, 0], "compass join": [1, 0], "compass contact": [0, 0]
};

export function sampleMetrics(now: Date): AdminMetrics {
  const today = todayInTokyo(now);
  const { current, previous } = periodsFor(today, 28);
  const weekStarts = weekStartsFor(today);
  const metrics = (site: string, id: string, since?: string): TriggerMetrics => {
    const [now28, before] = people[`${site} ${id}`];
    return {
      people: now28,
      previousPeople: since && previous.start < since ? null : before,
      weeks: weekStarts.map((monday, index) => (since && addDays(monday, 6) < since ? null : Math.round((now28 / 3.2) * (0.55 + ((index * 5 + id.length * 3) % 9) / 10)))),
      lastRecorded: now28 ? addDays(today, id === visitors.id ? -1 : -(1 + (id.length % 3))) : null
    };
  };
  return {
    today, days: 28, country: "jp", current, previous, weekStarts, thresholded: false,
    sites: Object.fromEntries(sites.map((site) => [site.id, Object.fromEntries([visitors, ...site.triggers].map(({ id, since }) => [id, metrics(site.id, id, since)]))])) as AdminMetrics["sites"],
    inquiries: { range: current, accepted: 2, recorded: 2 }
  };
}
