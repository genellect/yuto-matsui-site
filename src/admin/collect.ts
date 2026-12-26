import {
  ATTRIBUTE_ROWS,
  EARLIEST_DAY,
  addDays,
  attributes,
  daysBetween,
  periodIds,
  rangeOf,
  sites,
  todayInTokyo,
  visitors,
  type AdminMetrics,
  type Attribute,
  type CountryScope,
  type Period,
  type Site,
  type Trigger
} from "./metrics.ts";

// Turns GA4 Data API reports into the numbers of the admin page. Where the reports come from is
// the caller's business (src/admin/client.ts in the browser, a stand-in under test).

type Row = { dimensionValues?: { value: string }[]; metricValues: { value: string }[] };
export type Report = { rows?: Row[]; metadata?: { subjectToThresholding?: boolean } };
/** A report and what to do with its rows: the values of its dimensions in order, then the number. */
type Question = { request: Record<string, unknown>; read: (values: string[], number: number) => void };

const oneOf = (fieldName: string, values: readonly string[]) => ({ filter: { fieldName, inListFilter: { values } } });
const allOf = (...expressions: unknown[]) => ({ andGroup: { expressions } });
const named = (...names: string[]) => names.map((name) => ({ name }));

type Counted = { site: Site; trigger: Trigger };
const counted: readonly Counted[] = sites.flatMap((site) => [visitors, ...site.triggers].map((trigger) => ({ site, trigger })));

/**
 * People cannot be added up, so a number may only be a sum of rows that share nobody. Hosts qualify:
 * GA4 tells people apart by a cookie, which each host sets for itself. Pages and links do not.
 * Events without a page or a link therefore share one report per period, events tied to a page
 * share another, and every link trigger needs its own.
 */
const groups: { of: readonly Counted[]; dimensions: string[]; keys: (trigger: Trigger) => string[] }[] = [
  { of: counted.filter(({ trigger }) => !trigger.path && !trigger.links), dimensions: ["eventName"], keys: ({ event }) => [event] },
  { of: counted.filter(({ trigger }) => trigger.path), dimensions: ["eventName", "pagePath"], keys: ({ event, path }) => [event, path!] },
  ...counted.filter(({ trigger }) => trigger.links).map((item) => ({ of: [item], dimensions: [], keys: () => [] }))
];

function filterFor(items: readonly Counted[], country: CountryScope) {
  const values = <Value>(read: (item: Counted) => Value) => [...new Set(items.map(read))];
  const paths = values(({ trigger }) => trigger.path).filter((path) => path !== undefined);
  const links = items.length === 1 ? items[0].trigger.links : undefined;
  return allOf(
    oneOf("hostName", values(({ site }) => site).flatMap(({ hosts }) => hosts)),
    oneOf("eventName", values(({ trigger }) => trigger.event)),
    ...(country === "jp" ? [oneOf("country", ["Japan"])] : []),
    ...(paths.length ? [oneOf("pagePath", paths)] : []),
    ...(links ? [{ orGroup: { expressions: links.map((value) => ({ filter: { fieldName: "linkUrl", stringFilter: { matchType: "BEGINS_WITH", value } } })) } }] : [])
  );
}

export async function collect(runReports: (requests: unknown[]) => Promise<Report[]>, now: Date, country: CountryScope): Promise<AdminMetrics> {
  const today = todayInTokyo(now);
  const rangeNamed = (period: Period, which: "current" | "previous") => {
    const range = rangeOf(period, today)[which];
    return range ? [{ name: `${which}_${period}`, startDate: range.start, endDate: range.end }] : [];
  };
  // A report takes at most four date ranges.
  const both = periodIds.flatMap((period) => [...rangeNamed(period, "current"), ...rangeNamed(period, "previous")]);
  const inFours = <Item>(items: Item[]) => Array.from({ length: Math.ceil(items.length / 4) }, (_, index) => items.slice(index * 4, index * 4 + 4));
  const currentOnly = periodIds.flatMap((period) => rangeNamed(period, "current"));

  const key = (site: Site, trigger: Trigger) => `${site.id} ${trigger.id}`;
  const people = new Map<string, number>();
  const days = new Map<string, number>();
  const who = new Map<string, number>();
  const add = (map: Map<string, number>, name: string, number: number) => map.set(name, (map.get(name) ?? 0) + number);

  const questions: Question[] = [];
  for (const { of, dimensions, keys } of groups) {
    const dimensionFilter = filterFor(of, country);
    const read = (store: Map<string, number>) => ([host, ...values]: string[], number: number) => {
      const last = values.pop()!;
      for (const { site, trigger } of of) {
        if (site.hosts.includes(host) && keys(trigger).every((value, index) => value === values[index])) add(store, `${key(site, trigger)} ${last}`, number);
      }
    };
    for (const dateRanges of inFours(both)) {
      // With one range GA4 leaves its name out of the rows.
      const only = dateRanges.length === 1 ? dateRanges[0].name : undefined;
      questions.push({
        request: { dimensionFilter, dateRanges, dimensions: named("hostName", ...dimensions), metrics: named("totalUsers") },
        read: (values, number) => read(people)(only ? [...values, only] : values, number)
      });
    }
    questions.push({
      request: { dimensionFilter, dateRanges: [{ startDate: EARLIEST_DAY, endDate: addDays(today, -1) }], dimensions: named("hostName", ...dimensions, "date"), metrics: named("totalUsers"), limit: 100_000 },
      read: read(days)
    });
  }

  const everyone = counted.filter(({ trigger }) => trigger === visitors);
  for (const attribute of Object.keys(attributes) as Attribute[]) {
    const dimension = attribute === "region" && country === "all" ? "country" : attributes[attribute].dimension;
    for (const dateRanges of inFours(currentOnly)) {
      const only = dateRanges.length === 1 ? dateRanges[0].name : undefined;
      questions.push({
        request: { dimensionFilter: filterFor(everyone, country), dateRanges, dimensions: named("hostName", dimension), metrics: named("totalUsers"), limit: 100_000 },
        read: ([host, value, range = only], number) => {
          const site = sites.find(({ hosts }) => hosts.includes(host));
          if (site && value && value !== "(not set)") add(who, JSON.stringify([site.id, attribute, range, value]), number);
        }
      });
    }
  }

  const reports = await runReports(questions.map(({ request }) => request));
  reports.forEach(({ rows = [] }, index) => {
    for (const row of rows) questions[index].read((row.dimensionValues ?? []).map(({ value }) => value), Number(row.metricValues[0].value));
  });

  // Day keys end in GA4's "YYYYMMDD".
  const compact = (day: string) => day.replaceAll("-", "");
  const first = [...days.keys()].map((name) => name.slice(-8)).sort()[0];
  const firstDay = first ? `${first.slice(0, 4)}-${first.slice(4, 6)}-${first.slice(6)}` : addDays(today, -1);
  const everyDay = Array.from({ length: daysBetween(firstDay, today) }, (_, index) => addDays(firstDay, index));
  const perPeriod = <Value>(read: (period: Period) => Value) => Object.fromEntries(periodIds.map((period) => [period, read(period)])) as Record<Period, Value>;

  return {
    today, country, firstDay,
    thresholded: reports.some(({ metadata }) => metadata?.subjectToThresholding === true),
    sites: Object.fromEntries(sites.map((site) => [site.id, Object.fromEntries([visitors, ...site.triggers].map((trigger) => {
      const name = key(site, trigger);
      return [trigger.id, {
        people: perPeriod((period) => people.get(`${name} current_${period}`) ?? 0),
        previous: perPeriod((period) => {
          const { previous } = rangeOf(period, today);
          return !previous || (trigger.since && previous.start < trigger.since) ? null : people.get(`${name} previous_${period}`) ?? 0;
        }),
        daily: everyDay.map((day) => (trigger.since && day < trigger.since ? null : days.get(`${name} ${compact(day)}`) ?? 0))
      }];
    }))])) as AdminMetrics["sites"],
    attributes: Object.fromEntries(sites.map(({ id }) => [id, Object.fromEntries((Object.keys(attributes) as Attribute[]).map((attribute) => [attribute, perPeriod((period) =>
      [...who]
        .map(([name, number]) => ({ name: JSON.parse(name) as string[], people: number }))
        .filter(({ name }) => name[0] === id && name[1] === attribute && name[2] === `current_${period}`)
        .map(({ name, people: number }) => ({ value: name[3], people: number }))
        .sort((a, b) => b.people - a.people || a.value.localeCompare(b.value))
        .slice(0, ATTRIBUTE_ROWS))]))])) as AdminMetrics["attributes"]
  };
}

