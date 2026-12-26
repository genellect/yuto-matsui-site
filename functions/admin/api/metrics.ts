import {
  ATTRIBUTE_ROWS,
  GA4_PROPERTY_ID,
  LAST_RECORD_DAYS,
  MEASUREMENT_FIXED_ON,
  addDays,
  attributes,
  countryOptions,
  isoWeekKey,
  periodOptions,
  periodsFor,
  sites,
  todayInTokyo,
  visitors,
  weekStartsFor,
  type AdminMetrics,
  type AdminMetricsError,
  type Attribute,
  type AttributeRows,
  type CountryScope,
  type DateRange,
  type PeriodDays,
  type Site,
  type Trigger,
  type TriggerMetrics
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

type Report = { rows?: { dimensionValues?: { value: string }[]; metricValues: { value: string }[] }[]; metadata?: { subjectToThresholding?: boolean } };

const exactly = (fieldName: string, value: string) => ({ filter: { fieldName, stringFilter: { matchType: "EXACT", value } } });

function filterFor(site: Site, trigger: Trigger, country: CountryScope) {
  return {
    andGroup: {
      expressions: [
        { filter: { fieldName: "hostName", inListFilter: { values: site.hosts } } },
        exactly("eventName", trigger.event),
        ...(country === "jp" ? [exactly("country", "Japan")] : []),
        ...(trigger.path ? [exactly("pagePath", trigger.path)] : []),
        ...(trigger.links ? [{ orGroup: { expressions: trigger.links.map((value) => ({ filter: { fieldName: "linkUrl", stringFilter: { matchType: "BEGINS_WITH", value } } })) } }] : [])
      ]
    }
  };
}

const range = ({ start, end }: DateRange, name?: string) => ({ startDate: start, endDate: end, ...(name ? { name } : {}) });
const people = [{ name: "totalUsers" }];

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

async function collect(env: AdminEnv, token: string, now: Date, days: PeriodDays, country: CountryScope): Promise<AdminMetrics> {
  const today = todayInTokyo(now);
  const { current, previous } = periodsFor(today, days);
  const weekStarts = weekStartsFor(today);
  const weeks = { start: weekStarts[0], end: addDays(weekStarts.at(-1)!, 6) };
  const measured = sites.flatMap((site) => [visitors, ...site.triggers].map((trigger) => ({ site, trigger })));

  // People cannot be added up across rows, so every number is its own report.
  const requests: unknown[] = measured.flatMap(({ site, trigger }) => {
    const dimensionFilter = filterFor(site, trigger, country);
    return [
      { dimensionFilter, metrics: people, dateRanges: [range(current, "current"), range(previous, "previous")] },
      { dimensionFilter, metrics: people, dateRanges: [range(weeks)], dimensions: [{ name: "isoYearIsoWeek" }] },
      {
        dimensionFilter: filterFor(site, trigger, "jp"),
        metrics: [{ name: "eventCount" }],
        dateRanges: [{ startDate: addDays(today, -LAST_RECORD_DAYS), endDate: today }],
        dimensions: [{ name: "date" }],
        orderBys: [{ dimension: { dimensionName: "date" }, desc: true }],
        limit: 1
      }
    ];
  });

  const described = sites.flatMap((site) => (Object.keys(attributes) as Attribute[]).map((attribute) => ({ site, attribute })));
  const firstDescribed = requests.length;
  requests.push(...described.map(({ site, attribute }) => ({
    dimensionFilter: filterFor(site, visitors, country),
    metrics: people,
    dateRanges: [range(current)],
    dimensions: [{ name: attribute === "region" && country === "all" ? "country" : attributes[attribute].dimension }],
    orderBys: [{ metric: { metricName: "totalUsers" }, desc: true }],
    // One more than is shown, because "(not set)" is dropped.
    limit: ATTRIBUTE_ROWS + 1
  })));

  // The inquiry history is compared from the first whole day of recording.
  const { current: month } = periodsFor(today, 28);
  const recordedFrom = addDays(MEASUREMENT_FIXED_ON, 1);
  const start = month.start > recordedFrom ? month.start : recordedFrom;
  const compared = start <= month.end ? { start, end: month.end } : null;
  const portfolio = sites.find(({ id }) => id === "portfolio")!;
  if (compared) {
    const contact = portfolio.triggers.find(({ id }) => id === "contact")!;
    requests.push({ dimensionFilter: filterFor(portfolio, contact, "all"), metrics: [{ name: "eventCount" }], dateRanges: [range(compared)] });
  }

  const [reports, accepted] = await Promise.all([
    runReports(token, requests),
    compared ? acceptedInquiries(env.CONTACT_DB, compared).catch(() => null) : 0
  ]);

  const result = Object.fromEntries(sites.map(({ id }) => [id, {}])) as AdminMetrics["sites"];
  measured.forEach(({ site, trigger }, index) => {
    const [period, weekly, last] = reports.slice(index * 3, index * 3 + 3);
    const value = (report: Report, key: string) => Number(report.rows?.find((row) => row.dimensionValues?.[0]?.value === key)?.metricValues[0].value ?? 0);
    const day = last.rows?.[0]?.dimensionValues?.[0]?.value;
    result[site.id][trigger.id] = {
      people: value(period, "current"),
      previousPeople: trigger.since && previous.start < trigger.since ? null : value(period, "previous"),
      weeks: weekStarts.map((monday) => (trigger.since && addDays(monday, 6) < trigger.since ? null : value(weekly, isoWeekKey(monday)))),
      lastRecorded: day ? `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}` : null
    } satisfies TriggerMetrics;
  });
  const who = Object.fromEntries(sites.map(({ id }) => [id, {}])) as AdminMetrics["attributes"];
  described.forEach(({ site, attribute }, index) => {
    who[site.id][attribute] = (reports[firstDescribed + index].rows ?? [])
      .map((row): AttributeRows[number] => ({ value: row.dimensionValues?.[0]?.value ?? "", people: Number(row.metricValues[0].value) }))
      .filter(({ value }) => value && value !== "(not set)")
      .slice(0, ATTRIBUTE_ROWS);
  });
  const recorded = compared ? Number(reports.at(-1)!.rows?.[0]?.metricValues[0].value ?? 0) : 0;

  return {
    today, days, country, current, previous, weekStarts,
    thresholded: reports.some(({ metadata }) => metadata?.subjectToThresholding === true),
    sites: result,
    attributes: who,
    inquiries: accepted === null ? null : { range: compared, accepted, recorded }
  };
}

export async function onRequest({ request, env }: { request: Request; env: AdminEnv }, now = new Date()): Promise<Response> {
  if (request.method !== "GET") return respond(null, 405, { Allow: "GET" });
  try {
    await verifyAccess(request, env, now);
    const query = new URL(request.url).searchParams;
    const days = periodOptions.find((option) => String(option) === query.get("days")) ?? periodOptions[0];
    const country = countryOptions.find((option) => option === query.get("country")) ?? countryOptions[0];
    return respond(await collect(env, await analyticsToken(env, now), now, days, country), 200);
  } catch (error) {
    const failure = error instanceof Failure ? error : new Failure("ga4", 502, error instanceof Error ? error.name : "unknown");
    // Operational log without the token, the key or the signed-in address.
    console.log(JSON.stringify({ event: "admin_metrics", outcome: failure.code, status: failure.status, detail: failure.message }));
    return respond({ code: failure.code }, failure.status);
  }
}
