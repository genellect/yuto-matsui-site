import { afterEach, before, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { onRequest, type AdminEnv, type InquiryCounts } from "../functions/admin/api/metrics.ts";
import { lastRecorded, rangeOf, sites, todayInTokyo, warningsFor, type AdminMetrics } from "../src/admin/metrics.ts";

// Google, Cloudflare Access and D1 are all stand-ins; keys are generated for each run.
const TEAM = "owner-test.cloudflareaccess.com";
const AUD = "a".repeat(64);
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REPORTS_URL = "https://analyticsdata.googleapis.com/v1beta/properties/543532575:batchRunReports";
const NOW = new Date("2027-01-20T03:00:00Z");
const seconds = NOW.getTime() / 1000;
const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) };
const b64 = (value: ArrayBuffer | string) => Buffer.from(value as string).toString("base64url");

let access: CryptoKeyPair;
let stranger: CryptoKeyPair;
let serviceAccount = "";
let env: AdminEnv;
let batches: any[][] = [];
let tokenRequests: string[] = [];
let answer: (request: any) => unknown = () => ({});
let reportsResponse: (() => Response) | undefined;
let logs: string[] = [];
const realFetch = globalThis.fetch;
const realLog = console.log;

const history = (accepted: number, queries: unknown[][] = []): InquiryCounts => ({
  prepare: (query) => ({ bind: (...values) => ({ first: async () => { queries.push([query, ...values]); return { accepted }; } }) })
});

async function token(claims: Record<string, unknown> = {}, { signer = access, alg = "RS256", kid = "k1" } = {}) {
  const unsigned = `${b64(JSON.stringify({ alg, kid }))}.${b64(JSON.stringify({ iss: `https://${TEAM}`, aud: [AUD], exp: seconds + 600, nbf: seconds - 10, email: "owner@example.test", ...claims }))}`;
  return `${unsigned}.${b64(await crypto.subtle.sign(algorithm.name, signer.privateKey, Buffer.from(unsigned)))}`;
}
const get = (jwt?: string, query = "", method = "GET") => onRequest({
  request: new Request(`https://yuto-matsui.com/admin/api/metrics${query}`, { method, headers: jwt ? { "Cf-Access-Jwt-Assertion": jwt } : {} }), env
}, NOW);

before(async () => {
  [access, stranger] = await Promise.all([1, 2].map(() => crypto.subtle.generateKey(algorithm, true, ["sign", "verify"]))) as CryptoKeyPair[];
  const pem = Buffer.from(await crypto.subtle.exportKey("pkcs8", stranger.privateKey)).toString("base64").replace(/(.{64})/g, "$1\n");
  serviceAccount = JSON.stringify({ client_email: "reader@example.test", private_key: `-----BEGIN PRIVATE KEY-----\n${pem}\n-----END PRIVATE KEY-----\n` });
});
beforeEach(async () => {
  env = { ADMIN_ACCESS_TEAM_DOMAIN: TEAM, ADMIN_ACCESS_AUD: AUD, GA4_SERVICE_ACCOUNT: serviceAccount, CONTACT_DB: history(0) };
  batches = []; tokenRequests = []; logs = []; reportsResponse = undefined; answer = () => ({});
  console.log = (line: string) => { logs.push(line); };
  const jwk = await crypto.subtle.exportKey("jwk", access.publicKey);
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === `https://${TEAM}/cdn-cgi/access/certs`) return Response.json({ keys: [{ ...jwk, kid: "k1", use: "sig" }] });
    if (url === TOKEN_URL) { tokenRequests.push(String(init!.body)); return Response.json({ access_token: "ga-token" }); }
    if (url === REPORTS_URL) {
      assert.equal((init!.headers as Record<string, string>).Authorization, "Bearer ga-token");
      const { requests } = JSON.parse(String(init!.body));
      batches.push(requests);
      return reportsResponse?.() ?? Response.json({ reports: requests.map(answer) });
    }
    throw new Error(`Unexpected request: ${url}`);
  };
});
afterEach(() => { globalThis.fetch = realFetch; console.log = realLog; });

describe("who may read the numbers", () => {
  const refused = async (jwt: string | undefined) => {
    const response = await get(jwt);
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { code: "signed_out" });
    assert.equal(batches.length + tokenRequests.length, 0);
  };
  test("no token", () => refused(undefined));
  test("not a token", () => refused("a.b.c"));
  test("signed by someone else", async () => refused(await token({}, { signer: stranger })));
  test("unknown key", async () => refused(await token({}, { kid: "k2" })));
  test("unsigned algorithm", async () => refused(await token({}, { alg: "none" })));
  test("another application", async () => refused(await token({ aud: ["b".repeat(64)] })));
  test("another team", async () => refused(await token({ iss: "https://other.cloudflareaccess.com" })));
  test("expired", async () => refused(await token({ exp: seconds - 1 })));
  test("without an expiry", async () => refused(await token({ exp: undefined })));
  test("not valid yet", async () => refused(await token({ nbf: seconds + 3600 })));
  test("changed after signing", async () => {
    const [header, , signature] = (await token()).split(".");
    await refused(`${header}.${b64(JSON.stringify({ iss: `https://${TEAM}`, aud: [AUD], exp: seconds + 9999 }))}.${signature}`);
  });
  test("missing or malformed Access settings refuse everyone", async () => {
    for (const change of [{ ADMIN_ACCESS_AUD: undefined }, { ADMIN_ACCESS_AUD: "" }, { ADMIN_ACCESS_TEAM_DOMAIN: undefined }, { ADMIN_ACCESS_TEAM_DOMAIN: "evil.example/x.cloudflareaccess.com" }]) {
      env = { ...env, ADMIN_ACCESS_AUD: AUD, ADMIN_ACCESS_TEAM_DOMAIN: TEAM, ...change };
      const response = await get(await token());
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), { code: "access_configuration" });
    }
  });
  test("only GET", async () => assert.equal((await get(await token(), "", "POST")).status, 405));
});

/** People as GA4 would hold them: who, where, what, when. Reports are answered from this list. */
type Visit = { host: string; event: string; day: string; person: string; path?: string; link?: string; country?: string; region?: string };
function answerFrom(visits: Visit[]) {
  const field: Record<string, (visit: Visit) => string> = {
    hostName: (visit) => visit.host, eventName: (visit) => visit.event, pagePath: (visit) => visit.path ?? "/", linkUrl: (visit) => visit.link ?? "",
    country: (visit) => visit.country ?? "Japan", region: (visit) => visit.region ?? "(not set)", date: (visit) => visit.day.replaceAll("-", "")
  };
  const matches = (expression: any, visit: Visit): boolean => {
    if (expression.andGroup) return expression.andGroup.expressions.every((item: any) => matches(item, visit));
    if (expression.orGroup) return expression.orGroup.expressions.some((item: any) => matches(item, visit));
    const { fieldName, inListFilter, stringFilter } = expression.filter;
    const value = field[fieldName](visit);
    return inListFilter ? inListFilter.values.includes(value) : value.startsWith(stringFilter.value);
  };
  return (request: any) => {
    const rows = new Map<string, Set<string>>();
    let events = 0;
    for (const range of request.dateRanges) for (const visit of visits) {
      if (visit.day < range.startDate || visit.day > range.endDate || !matches(request.dimensionFilter, visit)) continue;
      events += 1;
      const values = (request.dimensions ?? []).map(({ name }: { name: string }) => (field[name] ?? (() => "(not set)"))(visit));
      const name = JSON.stringify(request.dateRanges.length > 1 ? [...values, range.name] : values);
      rows.set(name, (rows.get(name) ?? new Set()).add(visit.person));
    }
    if (request.metrics[0].name === "eventCount") return events ? { rows: [{ metricValues: [{ value: String(events) }] }] } : {};
    return { rows: [...rows].map(([name, persons]) => ({ dimensionValues: JSON.parse(name).map((value: string) => ({ value })), metricValues: [{ value: String(persons.size) }] })) };
  };
}

describe("the numbers", () => {
  const load = async (visits: Visit[], query = "") => {
    answer = answerFrom(visits);
    const response = await get(await token(), query);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    return await response.json() as AdminMetrics;
  };
  const app = { host: "cytellect.app" };

  test("one answer holds every period, each counting a person once", async () => {
    const view = (person: string, day: string) => ({ host: "yuto-matsui.com", event: "page_view", person, day });
    const metrics = await load([view("a", "2027-01-19"), view("a", "2027-01-15"), view("b", "2027-01-18"), view("c", "2027-01-05"), view("d", "2026-11-10"), view("e", "2026-09-01"), view("today", "2027-01-20")]);
    const { people, previous, daily } = metrics.sites.portfolio.visitors;
    assert.deepEqual(people, { d1: 1, d7: 2, d30: 3, d90: 4, all: 5 });
    assert.deepEqual(previous, { d1: 1, d7: 0, d30: 0, d90: 1, all: null });
    assert.equal(metrics.firstDay, "2026-09-01");
    assert.equal(daily.length, 141);
    assert.deepEqual(daily.slice(-5), [1, 0, 0, 1, 1]);
    assert.equal(lastRecorded(metrics.sites.portfolio.visitors, metrics.firstDay), "2027-01-19");
    assert.equal(lastRecorded(metrics.sites.compass.visitors, metrics.firstDay), null);
  });

  test("the LP's buttons into the demo are not counted as using it", async () => {
    const metrics = await load([
      { ...app, event: "demo_step_click", path: "/", person: "a", day: "2027-01-19" },
      { ...app, event: "demo_step_click", path: "/demo", person: "b", day: "2027-01-19" },
      { ...app, event: "page_view", path: "/demo", person: "b", day: "2027-01-19" },
      { ...app, event: "page_view", path: "/demo", person: "c", day: "2027-01-19" },
      { ...app, event: "page_view", path: "/", person: "a", day: "2027-01-19" }
    ]);
    const { visitors, "demo-open": open, "demo-use": use } = metrics.sites.cytellect;
    assert.deepEqual([visitors.people.d1, open.people.d1, use.people.d1], [3, 2, 1]);
  });

  test("a person following two links of one trigger is one person", async () => {
    const click = (link: string, person = "a") => ({ host: "yuto-matsui.com", event: "click", link, person, day: "2027-01-19" });
    const metrics = await load([click("https://github.com/genellect"), click("https://github.com/genellect/cytellect"), click("https://github.com/other"), click("https://cytellect.app/", "b")]);
    assert.equal(metrics.sites.portfolio.github.people.d7, 1);
    assert.equal(metrics.sites.portfolio.cytellect.people.d7, 1);
    assert.equal(metrics.sites.portfolio.topos.people.d7, 0);
  });

  test("Cytellect's former address counts, and Preview hosts do not", async () => {
    const metrics = await load([
      { host: "cytellect.vercel.app", event: "page_view", person: "old", day: "2026-10-28" }, { ...app, event: "page_view", person: "new", day: "2026-11-20" },
      { host: "x.yuto-matsui-site.pages.dev", event: "page_view", person: "p", day: "2026-11-20" }
    ]);
    assert.equal(metrics.sites.cytellect.visitors.people.d90, 2);
    assert.equal(metrics.sites.portfolio.visitors.people.all, 0);
  });

  test("days before an event existed are not measured, rather than zero", async () => {
    const metrics = await load([{ host: "compass-official.pages.dev", event: "page_view", person: "a", day: "2026-12-20" }]);
    const { previous, daily } = metrics.sites.compass.library;
    assert.deepEqual(previous, { d1: 0, d7: 0, d30: null, d90: null, all: null });
    assert.deepEqual(daily.slice(0, 8), [null, null, null, null, null, null, 0, 0]);
    assert.equal(metrics.sites.compass.scroll.previous.d30, 0);
  });

  test("Japan is the default; every country is one parameter away", async () => {
    const visits = [{ ...app, event: "page_view", person: "a", day: "2027-01-19", region: "Tokyo" }, { ...app, event: "page_view", person: "b", day: "2027-01-19", country: "United States", region: "Ohio" }];
    for (const query of ["", "?country=us"]) {
      const metrics = await load(visits, query);
      assert.deepEqual([metrics.country, metrics.sites.cytellect.visitors.people.d1], ["jp", 1]);
      assert.deepEqual(metrics.attributes.cytellect.region.d1, [{ value: "Tokyo", people: 1 }]);
    }
    const metrics = await load(visits, "?country=all");
    assert.deepEqual([metrics.country, metrics.sites.cytellect.visitors.people.d1], ["all", 2]);
    assert.deepEqual(metrics.attributes.cytellect.region.d1, [{ value: "Japan", people: 1 }, { value: "United States", people: 1 }]);
  });

  test("attributes are per period, largest first, five at most, without unset values", async () => {
    const from = (region: string, count: number, day: string) => Array.from({ length: count }, (_, index) => ({ ...app, event: "page_view", region, person: `${region}${index}`, day }));
    const metrics = await load([...from("Tokyo", 5, "2027-01-19"), ...from("(not set)", 4, "2027-01-19"), ...from("Osaka", 3, "2027-01-10"), ...from("Chiba", 2, "2027-01-10"), ...from("Kyoto", 2, "2027-01-10"), ...from("Nara", 1, "2027-01-10"), ...from("Mie", 1, "2027-01-10")]);
    const { region } = metrics.attributes.cytellect;
    assert.deepEqual(region.d7.map(({ value, people }) => `${value} ${people}`), ["Tokyo 5"]);
    assert.deepEqual(region.d30.map(({ value, people }) => `${value} ${people}`), ["Tokyo 5", "Osaka 3", "Chiba 2", "Kyoto 2", "Mie 1"]);
    assert.deepEqual(region.all, region.d30);
    assert.deepEqual(metrics.attributes.compass.region.all, []);
  });

  test("the requests stay within what GA4 and Workers allow", async () => {
    await load([]);
    assert(batches.every((batch) => batch.length <= 5));
    assert(batches.length <= 12, `${batches.length} batches`);
    assert(batches.flat().every((request) => request.dateRanges.length <= 4));
  });

  test("inquiries are counted, never read, from the first whole day of recording", async () => {
    const queries: unknown[][] = [];
    env.CONTACT_DB = history(2, queries);
    const metrics = await load([{ host: "yuto-matsui.com", event: "contact_submit", person: "a", day: "2027-01-10", country: "France" }]);
    assert.deepEqual(metrics.inquiries, { range: { start: "2026-12-27", end: "2027-01-19" }, accepted: 2, recorded: 1 });
    assert.equal(queries.length, 1);
    assert.match(String(queries[0][0]), /^SELECT COUNT\(\*\) AS accepted FROM inquiries WHERE disposition = 'accepted'/);
    assert.deepEqual(queries[0].slice(1), ["2026-12-26T15:00:00.000Z", "2027-01-19T15:00:00.000Z"]);
  });

  test("an unreadable history leaves the other numbers", async () => {
    env.CONTACT_DB = undefined;
    assert.equal((await load([])).inquiries, null);
  });

  test("the Google key signs a read-only request that Google can verify", async () => {
    await get(await token());
    const assertion = new URLSearchParams(tokenRequests[0]).get("assertion")!;
    const [header, claims, signature] = assertion.split(".");
    assert(await crypto.subtle.verify(algorithm.name, stranger.publicKey, Buffer.from(signature, "base64url"), Buffer.from(`${header}.${claims}`)));
    assert.deepEqual(JSON.parse(Buffer.from(claims, "base64url").toString()), {
      iss: "reader@example.test", scope: "https://www.googleapis.com/auth/analytics.readonly", aud: TOKEN_URL, iat: seconds, exp: seconds + 600
    });
  });
});

describe("failures name what to fix and reveal nothing", () => {
  const google = (status: number, error: unknown) => () => Response.json({ error }, { status });
  const cases: [string, string, () => void][] = [
    ["no key", "ga4_configuration", () => { env.GA4_SERVICE_ACCOUNT = undefined; }],
    ["a broken key", "ga4_configuration", () => { env.GA4_SERVICE_ACCOUNT = '{"client_email":"x","private_key":"nope"}'; }],
    ["no permission on the property", "ga4_permission", () => { reportsResponse = google(403, { status: "PERMISSION_DENIED", message: "secret project 123" }); }],
    ["the API is off", "ga4_disabled", () => { reportsResponse = google(403, { status: "PERMISSION_DENIED", details: [{ reason: "SERVICE_DISABLED" }] }); }],
    ["the quota is used up", "ga4_busy", () => { reportsResponse = google(429, { status: "RESOURCE_EXHAUSTED" }); }],
    ["a refused request", "ga4", () => { reportsResponse = google(400, { status: "INVALID_ARGUMENT" }); }],
    ["an answer without reports", "ga4", () => { reportsResponse = () => Response.json({}); }],
    ["an answer that is not JSON", "ga4", () => { reportsResponse = () => new Response("<html>"); }]
  ];
  for (const [name, code, arrange] of cases) test(name, async () => {
    arrange();
    const jwt = await token();
    const response = await get(jwt);
    assert(response.status >= 500);
    assert.deepEqual(await response.json(), { code });
    assert.equal(logs.length, 1);
    assert.doesNotMatch(logs[0], /secret project|owner@example|reader@example|PRIVATE KEY|ga-token/);
    assert(!logs[0].includes(jwt));
  });
});

describe("dates and warnings", () => {
  test("the day changes at midnight in Tokyo", () => {
    assert.equal(todayInTokyo(new Date("2026-12-26T14:59:59Z")), "2026-12-26");
    assert.equal(todayInTokyo(new Date("2026-12-26T15:00:00Z")), "2026-12-27");
  });
  test("periods are whole days up to yesterday and adjoin the one before", () => {
    assert.deepEqual(rangeOf("d1", "2027-03-01"), { current: { start: "2027-02-28", end: "2027-02-28" }, previous: { start: "2027-02-27", end: "2027-02-27" } });
    assert.deepEqual(rangeOf("d30", "2027-03-01"), { current: { start: "2027-01-30", end: "2027-02-28" }, previous: { start: "2026-12-31", end: "2027-01-29" } });
    assert.deepEqual(rangeOf("all", "2027-03-01", "2026-08-28"), { current: { start: "2026-08-28", end: "2027-02-28" }, previous: null });
  });

  const metrics = (last: Partial<Record<string, string | null>>, inquiries: AdminMetrics["inquiries"] = null) => ({
    today: "2027-01-20", firstDay: "2027-01-01", inquiries,
    sites: Object.fromEntries(sites.map(({ id }) => {
      const day = id in last ? last[id] : "2027-01-19";
      return [id, { visitors: { daily: Array.from({ length: 19 }, (_, index) => (day && index < Number(day.slice(8)) ? 1 : 0)) } }];
    }))
  }) as unknown as AdminMetrics;
  const ids = (value: AdminMetrics) => warningsFor(value).map(({ id }) => id);
  test("a site is silent only after its own number of days", () => {
    assert.deepEqual(ids(metrics({})), []);
    assert.deepEqual(ids(metrics({ portfolio: "2027-01-18", cytellect: "2027-01-14", compass: "2027-01-07" })), []);
    assert.deepEqual(ids(metrics({ portfolio: "2027-01-17", cytellect: "2027-01-13", compass: "2027-01-06" })), ["portfolio", "cytellect", "compass"]);
    assert.deepEqual(ids(metrics({ compass: null })), ["compass"]);
  });
  test("accepted inquiries that GA4 never saw are reported", () => {
    const range = { start: "2026-12-27", end: "2027-01-19" };
    assert.deepEqual(ids(metrics({}, { range, accepted: 2, recorded: 0 })), ["inquiries"]);
    assert.deepEqual(ids(metrics({}, { range, accepted: 2, recorded: 1 })), []);
    assert.deepEqual(ids(metrics({}, { range, accepted: 0, recorded: 0 })), []);
  });
});
