import { addDays, sites, todayInTokyo, visitors } from "../../src/admin/metrics";
import type { Visit } from "./fake-ga4";

/** Invented visits over 120 days: every trigger of every site is used, some by several people. */
export function inventedVisits(now: Date): Visit[] {
  const today = todayInTokyo(now);
  return sites.flatMap((site, place) => [visitors, ...site.triggers].flatMap((trigger, order) =>
    Array.from({ length: trigger === visitors ? 60 : 24 - order * 2 }, (_, index) => ({
      host: site.hosts[0],
      event: trigger.event,
      day: addDays(today, -1 - ((index * index + order * 3) % 120)),
      person: `${site.id}-${(index * (place + 2)) % 41}`,
      path: trigger.path ?? "/",
      link: trigger.links?.[index % trigger.links.length],
      region: ["Tokyo", "Tokyo", "Osaka", "Kanagawa"][index % 4],
      source: ["(direct)", "google"][index % 2],
      country: index % 6 === 5 ? "United States" : "Japan"
    }))));
}
