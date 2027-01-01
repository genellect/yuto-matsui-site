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
  type Trigger,
  type TriggerMetrics
} from "./metrics.ts";

// Turns GA4 Data API reports into the numbers of the admin page. Where the reports come from is
// the caller's business (src/admin/client.ts in the browser, a stand-in under test).

type Row = { dimensionValues?: { value: string }[]; metricValues: { value: string }[] };
export type Report = { rows?: Row[]; metadata?: { subjectToThresholding?: boolean } };
/** A report and what to do with its rows: the values of its dimensions in order, then the number. */
type Question = { request: Record<string, unknown>; read: (values: string[], number: number) => void };

const oneOf = (fieldName: string, values: readonly string[]) => ({ filter: { fieldName, inListFilter: { values } } });
const allOf = (...expressions: unknown[]) => ({ andGroup: { expressions } });
const anyOf = (...expressions: unknown[]) => ({ orGroup: { expressions } });
const named = (...names: string[]) => names.map((name) => ({ name }));

type Counted = { site: Site; trigger: Trigger };
const counted: readonly Counted[] = sites.flatMap((site) => [visitors, ...site.triggers].map((trigger) => ({ site, trigger })));
const linked = sites.map((site) => counted.filter((item) => item.site === site && item.trigger.links));

/**
 * People cannot be added up, so a number may only be a sum of rows that share nobody. Hosts qualify:
 * GA4 tells people apart by a cookie, which each host sets for itself. Pages and links do not.
 * Events without a page or a link therefore share one report per period, events tied to a page
 * share another, and a link trigger shares its own only with one of each other site.
 */
const groups: { of: readonly Counted[]; dimensions: string[]; keys: (trigger: Trigger) => string[] }[] = [
  { of: counted.filter(({ trigger }) => !trigger.path && !trigger.links), dimensions: ["eventName"], keys: ({ event }) => [event] },
  { of: counted.filter(({ trigger }) => trigger.path), dimensions: ["eventName", "pagePath"], keys: ({ event, path }) => [event, path!] },
  ...Array.from({ length: Math.max(...linked.map(({ length }) => length)) }, (_, index) => ({ of: linked.flatMap((items) => items[index] ?? []), dimensions: [], keys: () => [] }))
];

function filterFor(items: readonly Counted[], country: CountryScope) {
  const values = <Value>(read: (item: Counted) => Value) => [...new Set(items.map(read))];
  const paths = values(({ trigger }) => trigger.path).filter((path) => path !== undefined);
  // Each site has its own links, so a link only counts on the site it belongs to.
  const links = items.filter(({ trigger }) => trigger.links).map(({ site, trigger }) => allOf(
    oneOf("hostName", site.hosts),
    anyOf(...trigger.links!.map((value) => ({ filter: { fieldName: "linkUrl", stringFilter: { matchType: "BEGINS_WITH", value } } })))
  ));
  return allOf(
    oneOf("hostName", values(({ site }) => site).flatMap(({ hosts }) => hosts)),
    oneOf("eventName", values(({ trigger }) => trigger.event)),
    ...(country === "jp" ? [oneOf("country", ["Japan"])] : []),
    ...(paths.length ? [oneOf("pagePath", paths)] : []),
    ...(links.length ? [anyOf(...links)] : [])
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

  // The visitors again, told apart by one thing. Under "last" stands the range, or the day where days are asked for.
  const everyone = counted.filter(({ trigger }) => trigger === visitors);
  const tellApart = (by: string, dateRanges: { name?: string; startDate: string; endDate: string }[], ...dimensions: string[]) => {
    const only = dateRanges.length === 1 ? dateRanges[0].name : undefined;
    questions.push({
      request: { dimensionFilter: filterFor(everyone, country), dateRanges, dimensions: named("hostName", ...dimensions), metrics: named("totalUsers"), limit: 100_000 },
      read: ([host, value, last = only], number) => {
        const site = sites.find(({ hosts }) => hosts.includes(host));
        if (site && value && value !== "(not set)") add(who, JSON.stringify([site.id, by, last, value]), number);
      }
    });
  };
  for (const attribute of Object.keys(attributes) as Attribute[]) {
    const dimension = attribute === "region" && country === "all" ? "country" : attributes[attribute].dimension;
    for (const dateRanges of inFours(currentOnly)) tellApart(attribute, dateRanges, dimension);
  }
  for (const dateRanges of inFours(both)) tellApart("page", dateRanges, "pagePath");
  tellApart("page", [{ startDate: EARLIEST_DAY, endDate: addDays(today, -1) }], "pagePath", "date");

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

  const numbers = (read: (last: string) => number | undefined, since?: string): TriggerMetrics => ({
    people: perPeriod((period) => read(`current_${period}`) ?? 0),
    previous: perPeriod((period) => {
      const { previous } = rangeOf(period, today);
      return !previous || (since && previous.start < since) ? null : read(`previous_${period}`) ?? 0;
    }),
    daily: everyDay.map((day) => (since && day < since ? null : read(compact(day)) ?? 0))
  });
  const told = [...who].map(([name, number]) => ({ name: JSON.parse(name) as string[], people: number }));

  return {
    today, country, firstDay,
    thresholded: reports.some(({ metadata }) => metadata?.subjectToThresholding === true),
    sites: Object.fromEntries(sites.map((site) => [site.id, Object.fromEntries([visitors, ...site.triggers].map((trigger) => {
      const name = key(site, trigger);
      return [trigger.id, numbers((last) => people.get(`${name} ${last}`) ?? days.get(`${name} ${last}`), trigger.since)];
    }))])) as AdminMetrics["sites"],
    pages: Object.fromEntries(sites.map(({ id }) => {
      const paths = [...new Set(told.filter(({ name }) => name[0] === id && name[1] === "page").map(({ name }) => name[3]))].sort();
      return [id, paths.map((path) => ({ path, ...numbers((last) => who.get(JSON.stringify([id, "page", last, path]))) }))];
    })) as AdminMetrics["pages"],
    attributes: Object.fromEntries(sites.map(({ id }) => [id, Object.fromEntries((Object.keys(attributes) as Attribute[]).map((attribute) => [attribute, perPeriod((period) =>
      told
        .filter(({ name }) => name[0] === id && name[1] === attribute && name[2] === `current_${period}`)
        .map(({ name, people: number }) => ({ value: name[3], people: number }))
        .sort((a, b) => b.people - a.people || a.value.localeCompare(b.value))
        .slice(0, ATTRIBUTE_ROWS))]))])) as AdminMetrics["attributes"]
  };
}

