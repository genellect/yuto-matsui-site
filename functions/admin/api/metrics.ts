import {
  ATTRIBUTE_ROWS,
  EARLIEST_DAY,
  GA4_PROPERTY_ID,
  MEASUREMENT_FIXED_ON,
  addDays,
  attributes,
  countryOptions,
  daysBetween,
  periodIds,
  rangeOf,
  sites,
  todayInTokyo,
  visitors,
  type AdminMetrics,
  type AdminMetricsError,
  type Attribute,
  type CountryScope,
  type DateRange,
  type Period,
  type Site,
  type Trigger
} from "../../../src/admin/metrics.ts";

// Numbers for /admin/. Cloudflare Access guards yuto-matsui.com/admin, but this Function also
// answers on the pages.dev hosts, where Access does not run. It therefore verifies Access's
// signature itself and returns nothing without it. See docs/admin/metrics.md.

const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const REPORTS_ENDPOINT = `https://analyticsdata.googleapis.com/v1beta/properties/${GA4_PROPERTY_ID}:batchRunReports`;
const TIMEOUT_MS = 20_000;
const REPORTS_PER_BATCH = 5;
/** GA4 allows 10 concurrent requests per property; two batches stay within it however they are counted. */
const PARALLEL_BATCHES = 2;

/** The part of the D1 binding this Function uses. */
export type InquiryCounts = { prepare(query: string): { bind(...values: unknown[]): { first(): Promise<Record<string, unknown> | null> } } };
export type AdminEnv = {
  /** Such as "example.cloudflareaccess.com". */
  ADMIN_ACCESS_TEAM_DOMAIN?: string;
  /** Application Audience (AUD) tag of the Access application. */
  ADMIN_ACCESS_AUD?: string;
  /** The service account's JSON key, as downloaded. */
  GA4_SERVICE_ACCOUNT?: string;
  CONTACT_DB?: InquiryCounts;
};

class Failure extends Error {
  readonly code: AdminMetricsError;
  readonly status: number;
  constructor(code: AdminMetricsError, status: number, detail = "") {
    super(detail);
    this.code = code;
    this.status = status;
  }
}

function respond(body: unknown, status: number, extra: Record<string, string> = {}) {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { "Cache-Control": "private, no-store", "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", ...extra }
  });
}

const encoder = new TextEncoder();
const RSA = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" } as const;
const fromBase64 = (value: string) => Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (character) => character.charCodeAt(0));
const toBase64Url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const decodePart = (part: string): Record<string, unknown> => JSON.parse(new TextDecoder().decode(fromBase64(part)));

/** Accepts only a token that Access signed for this application and that is valid now. */
async function verifyAccess(request: Request, env: AdminEnv, now: Date) {
  const team = env.ADMIN_ACCESS_TEAM_DOMAIN?.trim().toLowerCase() ?? "";
  const audience = env.ADMIN_ACCESS_AUD?.trim() ?? "";
  if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(team) || !/^[0-9a-f]{64}$/.test(audience)) throw new Failure("access_configuration", 503);

  const parts = request.headers.get("Cf-Access-Jwt-Assertion")?.split(".") ?? [];
  if (parts.length !== 3) throw new Failure("signed_out", 403, "no_token");
  let valid = false;
  try {
    const [header, claims] = [decodePart(parts[0]), decodePart(parts[1])];
    const seconds = now.getTime() / 1000;
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (
      header.alg === "RS256" &&
      claims.iss === `https://${team}` &&
      audiences.includes(audience) &&
      typeof claims.exp === "number" && claims.exp > seconds &&
      (claims.nbf === undefined || (typeof claims.nbf === "number" && claims.nbf <= seconds + 60))
    ) {
      const response = await fetch(`https://${team}/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      const { keys } = await response.json() as { keys: (JsonWebKey & { kid?: string })[] };
      const jwk = keys.find((key) => key.kid === header.kid);
      if (jwk) {
        const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e }, RSA, false, ["verify"]);
        valid = await crypto.subtle.verify(RSA.name, key, fromBase64(parts[2]), encoder.encode(`${parts[0]}.${parts[1]}`));
      }
    }
  } catch {
    throw new Failure("signed_out", 403, "unverifiable");
  }
  if (!valid) throw new Failure("signed_out", 403, "rejected");
}

/** Exchanges the service account key for a read-only GA4 token. */
async function analyticsToken(env: AdminEnv, now: Date) {
  let email = "";
  let key: CryptoKey;
  try {
    const account = JSON.parse(env.GA4_SERVICE_ACCOUNT ?? "") as { client_email: string; private_key: string };
    email = account.client_email;
    const der = fromBase64(account.private_key.replace(/-----[A-Z ]+-----|\s/g, ""));
    key = await crypto.subtle.importKey("pkcs8", der, RSA, false, ["sign"]);
  } catch {
    throw new Failure("ga4_configuration", 503);
  }
  const issued = Math.floor(now.getTime() / 1000);
  const part = (value: unknown) => toBase64Url(encoder.encode(JSON.stringify(value)));
  const unsigned = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iss: email, scope: "https://www.googleapis.com/auth/analytics.readonly", aud: TOKEN_ENDPOINT, iat: issued, exp: issued + 600 })}`;
  const signature = new Uint8Array(await crypto.subtle.sign(RSA.name, key, encoder.encode(unsigned)));
  const response = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${toBase64Url(signature)}` }),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  const { access_token: token } = await response.json() as { access_token?: string };
  // Google refuses a deleted or disabled key here.
  if (!response.ok || !token) throw new Failure("ga4_configuration", 503, `token_${response.status}`);
  return token;
}

type Row = { dimensionValues?: { value: string }[]; metricValues: { value: string }[] };
type Report = { rows?: Row[]; metadata?: { subjectToThresholding?: boolean } };
/** A report and what to do with its rows: the values of its dimensions in order, then the number. */
type Question = { request: Record<string, unknown>; read: (values: string[], number: number) => void };

const oneOf = (fieldName: string, values: readonly string[]) => ({ filter: { fieldName, inListFilter: { values } } });
const allOf = (...expressions: unknown[]) => ({ andGroup: { expressions } });
const named = (...names: string[]) => names.map((name) => ({ name }));

async function runReports(token: string, requests: unknown[]): Promise<Report[]> {
  const batches = Array.from({ length: Math.ceil(requests.length / REPORTS_PER_BATCH) }, (_, index) => requests.slice(index * REPORTS_PER_BATCH, (index + 1) * REPORTS_PER_BATCH));
  const results: Report[][] = [];
  let next = 0;
  const work = async () => {
    while (next < batches.length) {
      const index = next++;
      const response = await fetch(REPORTS_ENDPOINT, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ requests: batches[index] }),
        signal: AbortSignal.timeout(TIMEOUT_MS)
      });
      const body = await response.json() as { reports?: Report[]; error?: { status?: string; details?: { reason?: string }[] } };
      if (response.status === 429) throw new Failure("ga4_busy", 502, "429");
      if (response.status === 403) throw new Failure(body.error?.details?.some(({ reason }) => reason === "SERVICE_DISABLED") ? "ga4_disabled" : "ga4_permission", 502, "403");
      if (!response.ok || body.reports?.length !== batches[index].length) throw new Failure("ga4", 502, `${response.status}_${body.error?.status ?? "incomplete"}`);
      results[index] = body.reports;
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_BATCHES }, work));
  return results.flat();
}

/** Inquiries the Contact Function accepted. Reads only their number. */
async function acceptedInquiries(db: InquiryCounts | undefined, days: DateRange) {
  const row = await db!.prepare("SELECT COUNT(*) AS accepted FROM inquiries WHERE disposition = 'accepted' AND received_at >= ? AND received_at < ?")
    .bind(new Date(`${days.start}T00:00:00+09:00`).toISOString(), new Date(`${addDays(days.end, 1)}T00:00:00+09:00`).toISOString())
    .first();
  return Number(row!.accepted);
}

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

async function collect(env: AdminEnv, token: string, now: Date, country: CountryScope): Promise<AdminMetrics> {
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

  // The inquiry history is compared from the first whole day of recording, whatever the country.
  const { current: month } = rangeOf("d30", today);
  const recordedFrom = addDays(MEASUREMENT_FIXED_ON, 1);
  const start = month.start > recordedFrom ? month.start : recordedFrom;
  const compared = start <= month.end ? { start, end: month.end } : null;
  let recorded = 0;
  if (compared) {
    questions.push({
      request: {
        dimensionFilter: filterFor(counted.filter(({ site, trigger }) => site.id === "portfolio" && trigger.id === "contact"), "all"),
        dateRanges: [{ startDate: compared.start, endDate: compared.end }], metrics: named("eventCount")
      },
      read: (_, number) => { recorded += number; }
    });
  }

  const [reports, accepted] = await Promise.all([
    runReports(token, questions.map(({ request }) => request)),
    compared ? acceptedInquiries(env.CONTACT_DB, compared).catch(() => null) : 0
  ]);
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
        .slice(0, ATTRIBUTE_ROWS))]))])) as AdminMetrics["attributes"],
    inquiries: accepted === null ? null : { range: compared, accepted, recorded }
  };
}

export async function onRequest({ request, env }: { request: Request; env: AdminEnv }, now = new Date()): Promise<Response> {
  if (request.method !== "GET") return respond(null, 405, { Allow: "GET" });
  try {
    await verifyAccess(request, env, now);
    const asked = new URL(request.url).searchParams.get("country");
    const country = countryOptions.find((option) => option === asked) ?? countryOptions[0];
    return respond(await collect(env, await analyticsToken(env, now), now, country), 200);
  } catch (error) {
    const failure = error instanceof Failure ? error : new Failure("ga4", 502, error instanceof Error ? error.name : "unknown");
    // Operational log without the token, the key or the signed-in address.
    console.log(JSON.stringify({ event: "admin_metrics", outcome: failure.code, status: failure.status, detail: failure.message }));
    return respond({ code: failure.code }, failure.status);
  }
}
