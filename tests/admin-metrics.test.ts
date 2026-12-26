import { afterEach, before, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { onRequest, type AdminEnv, type InquiryCounts } from "../functions/admin/api/metrics.ts";
import { isoWeekKey, periodsFor, sites, todayInTokyo, warningsFor, weekStartsFor, type AdminMetrics } from "../src/admin/metrics.ts";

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

describe("the numbers", () => {
  const eventOf = (request: any) => request.dimensionFilter.andGroup.expressions.find((item: any) => item.filter?.fieldName === "eventName").filter.stringFilter.value;
  const has = (request: any, text: string) => JSON.stringify(request.dimensionFilter).includes(text);
  const row = (value: number, dimension?: string) => ({ metricValues: [{ value: String(value) }], ...(dimension ? { dimensionValues: [{ value: dimension }] } : {}) });

  test("each trigger is its own report, placed where the page reads it", async () => {
    answer = (request) => {
      if (eventOf(request) !== "demo_step_click") return {};
      assert(has(request, '"pagePath"') && has(request, '"/demo"'));
      if (request.dimensions?.[0].name === "isoYearIsoWeek") return { rows: [row(4, "202702")] };
      if (request.dimensions?.[0].name === "date") return { rows: [row(9, "20270118")] };
      return { rows: [row(7, "current"), row(3, "previous")] };
    };
    const response = await get(await token());
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    const metrics = await response.json() as AdminMetrics;
    assert.deepEqual(metrics.current, { start: "2026-12-23", end: "2027-01-19" });
    assert.deepEqual(metrics.previous, { start: "2026-11-25", end: "2026-12-22" });
    const use = metrics.sites.cytellect["demo-use"];
    assert.equal(use.people, 7);
    assert.equal(use.previousPeople, 3);
    assert.equal(use.lastRecorded, "2027-01-18");
    assert.equal(use.weeks.at(-1), 4);
    assert.equal(metrics.weekStarts.at(-1), "2027-01-11");
    assert.deepEqual(metrics.sites.cytellect["demo-open"], { people: 0, previousPeople: 0, weeks: Array(12).fill(0), lastRecorded: null });
    assert(batches.every((batch) => batch.length <= 5));
  });

  test("days before an event existed are not measured, rather than zero", async () => {
    const metrics = await (await get(await token())).json() as AdminMetrics;
    const { previousPeople, weeks } = metrics.sites.compass.library;
    assert.equal(previousPeople, null);
    // The week of 21 December includes the day recording began.
    assert.deepEqual(weeks, [...Array(8).fill(null), 0, 0, 0, 0]);
    assert.equal(metrics.weekStarts[8], "2026-12-21");
    assert.equal(metrics.sites.compass.scroll.previousPeople, 0);
  });

  test("Japan is the default; the last record always looks at Japan", async () => {
    await get(await token());
    assert(batches.flat().slice(0, -1).every((request) => has(request, '"Japan"')));
    batches = [];
    const metrics = await (await get(await token(), "?days=90&country=all")).json() as AdminMetrics;
    assert.equal(metrics.days, 90);
    assert.equal(metrics.country, "all");
    assert.deepEqual(batches.flat().filter((request) => request.dimensions?.[0].name === "country").length, 3);
    for (const request of batches.flat()) assert.equal(has(request, '"Japan"'), request.dimensions?.[0].name === "date");
  });

  test("attributes describe the visitors, largest first, without unset values", async () => {
    answer = (request) => (request.dimensions?.[0].name === "region" && has(request, "cytellect.app")
      ? { rows: [row(9, "Tokyo"), row(4, "(not set)"), row(3, "Osaka"), row(2, "Chiba"), row(2, "Kyoto"), row(1, "Nara")] } : {});
    const metrics = await (await get(await token())).json() as AdminMetrics;
    assert.deepEqual(metrics.attributes.cytellect.region.map(({ value, people }) => `${value} ${people}`), ["Tokyo 9", "Osaka 3", "Chiba 2", "Kyoto 2", "Nara 1"]);
    assert.deepEqual(metrics.attributes.compass, { region: [], source: [], device: [], visit: [], language: [] });
    const asked = batches.flat().filter((request) => request.orderBys?.[0].metric);
    assert.equal(asked.length, 15);
    assert(asked.every((request) => eventOf(request) === "page_view" && request.limit === 6));
  });

  test("unknown options fall back to the defaults", async () => {
    const metrics = await (await get(await token(), "?days=9999&country=us")).json() as AdminMetrics;
    assert.deepEqual([metrics.days, metrics.country], [28, "jp"]);
  });

  test("inquiries are counted, never read, from the first whole day of recording", async () => {
    const queries: unknown[][] = [];
    env.CONTACT_DB = history(2, queries);
    const metrics = await (await get(await token())).json() as AdminMetrics;
    assert.deepEqual(metrics.inquiries, { range: { start: "2026-12-27", end: "2027-01-19" }, accepted: 2, recorded: 0 });
    assert.equal(queries.length, 1);
    assert.match(String(queries[0][0]), /^SELECT COUNT\(\*\) AS accepted FROM inquiries WHERE disposition = 'accepted'/);
    assert.deepEqual(queries[0].slice(1), ["2026-12-26T15:00:00.000Z", "2027-01-19T15:00:00.000Z"]);
  });

  test("an unreadable history leaves the other numbers", async () => {
    env.CONTACT_DB = undefined;
    const response = await get(await token());
    assert.equal(response.status, 200);
    assert.equal((await response.json() as AdminMetrics).inquiries, null);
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
  test("periods are whole days and adjoin", () => {
    assert.deepEqual(periodsFor("2027-03-01", 28), { current: { start: "2027-02-01", end: "2027-02-28" }, previous: { start: "2027-01-04", end: "2027-01-31" } });
  });
  test("weeks are complete, start on Monday and carry GA4's ISO number across years", () => {
    assert.equal(weekStartsFor("2026-12-28").at(-1), "2026-12-21");
    assert.equal(weekStartsFor("2026-12-27").at(-1), "2026-12-14");
    assert.equal(weekStartsFor("2026-12-28").length, 12);
    for (const [monday, key] of [["2026-12-21", "202652"], ["2026-12-28", "202653"], ["2027-01-04", "202701"], ["2024-12-30", "202501"], ["2025-12-29", "202601"]]) assert.equal(isoWeekKey(monday), key);
  });

  const metrics = (last: Partial<Record<string, string | null>>, inquiries: AdminMetrics["inquiries"] = null) => ({
    today: "2027-01-20", inquiries, sites: Object.fromEntries(sites.map(({ id }) => [id, { visitors: { lastRecorded: id in last ? last[id] : "2027-01-19" } }]))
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
