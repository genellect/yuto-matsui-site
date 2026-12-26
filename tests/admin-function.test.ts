import { afterEach, before, beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { onRequest, type AdminEnv } from "../functions/admin/api.ts";
import { ADMIN_GOOGLE_CLIENT_ID } from "../src/site.ts";

// Google is a stand-in: the keys are made here and nothing leaves the machine.
const ORIGIN = "https://yuto-matsui.com";
const OWNER = "owner@example.com";
const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) };
const b64 = (value: ArrayBuffer | string) => Buffer.from(value as string).toString("base64url");
let google: CryptoKeyPair, stranger: CryptoKeyPair, service: CryptoKeyPair;
let env: AdminEnv;
const accountFor = async (pair: CryptoKeyPair) => JSON.stringify({
  client_email: "reader@example.iam.gserviceaccount.com",
  private_key: `-----BEGIN PRIVATE KEY-----\n${Buffer.from(await crypto.subtle.exportKey("pkcs8", pair.privateKey)).toString("base64").replace(/(.{64})/g, "$1\n")}\n-----END PRIVATE KEY-----\n`
});

before(async () => {
  [google, stranger, service] = await Promise.all([1, 2, 3].map(() => crypto.subtle.generateKey(algorithm, true, ["sign", "verify"]))) as CryptoKeyPair[];
});

const seconds = () => Math.floor(Date.now() / 1000);
async function credential(claims: Record<string, unknown> = {}, { signer = google, header = {} }: { signer?: CryptoKeyPair; header?: Record<string, unknown> } = {}) {
  const unsigned = [{ alg: "RS256", kid: "k1", ...header }, { iss: "https://accounts.google.com", aud: ADMIN_GOOGLE_CLIENT_ID, email: OWNER, email_verified: true, iat: seconds(), exp: seconds() + 3600, ...claims }]
    .map((part) => b64(JSON.stringify(part))).join(".");
  return `${unsigned}.${b64(await crypto.subtle.sign(algorithm.name, signer.privateKey, Buffer.from(unsigned)))}`;
}

const realFetch = globalThis.fetch;
let calls: { url: string; init?: RequestInit }[] = [];
let ga4: () => Response;
let token: () => Response;
beforeEach(async () => {
  calls = [];
  env = { ADMIN_EMAIL: ` ${OWNER.toUpperCase()} `, GA4_SERVICE_ACCOUNT: await accountFor(service) };
  ga4 = () => Response.json({ reports: [{ rows: [] }] });
  token = () => Response.json({ access_token: "ga4-token", expires_in: 3599 });
  mock.method(console, "error", () => {});
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    if (url === "https://www.googleapis.com/oauth2/v3/certs") return Response.json({ keys: [{ ...await crypto.subtle.exportKey("jwk", google.publicKey), kid: "k1" }] });
    if (url === "https://oauth2.googleapis.com/token") return token();
    if (url === "https://analyticsdata.googleapis.com/v1beta/properties/543532575:batchRunReports") return ga4();
    throw new Error(`unexpected request: ${url}`);
  };
});
afterEach(() => { globalThis.fetch = realFetch; mock.restoreAll(); });

const send = (body: unknown, { method = "POST", origin = ORIGIN as string | null, cookie = "" } = {}) => onRequest({
  env,
  request: new Request(`${ORIGIN}/admin/api`, { method, headers: { ...(origin ? { Origin: origin } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: method === "GET" ? undefined : typeof body === "string" ? body : JSON.stringify(body) })
});
const signIn = async (value?: string) => {
  const response = await send({ credential: value ?? await credential() });
  return { response, header: response.headers.get("Set-Cookie") ?? "", cookie: (response.headers.get("Set-Cookie") ?? "").split(";")[0] };
};
const refused = async (response: Response, status: number, error: string) => {
  assert.deepEqual([response.status, (await response.clone().json()).error], [status, error]);
  assert.equal(response.headers.get("Set-Cookie"), null);
};
const asksGa4 = () => calls.filter(({ url }) => url.includes("analyticsdata")).length;

describe("signing in", () => {
  test("gives the owner a session that scripts and other sites cannot use", async () => {
    const { response, header } = await signIn();
    assert.equal(response.status, 200);
    assert.match(header, /^__Secure-admin=\d+\.[\w-]{43}; Path=\/admin; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict$/);
    assert(!JSON.stringify([...response.headers]).includes(OWNER));
  });
  test("refuses every other account", async () => {
    await refused((await signIn(await credential({ email: "someone@example.com" }))).response, 403, "not_allowed");
  });
  const claims: [string, () => Promise<string>][] = [
    ["signed by someone else", () => credential({}, { signer: stranger })],
    ["signed with an unknown key", () => credential({}, { header: { kid: "k2" } })],
    ["without a signature", async () => `${b64(JSON.stringify({ alg: "none", kid: "k1" }))}.${(await credential()).split(".")[1]}.`],
    ["made for another site", () => credential({ aud: "other.apps.googleusercontent.com" })],
    ["from another issuer", () => credential({ iss: "https://example.com" })],
    ["that has expired", () => credential({ exp: seconds() - 1 })],
    ["that is an old copy", () => credential({ iat: seconds() - 1200 })],
    ["with an unverified address", () => credential({ email_verified: false })],
    ["that is not a token", async () => "nonsense"]
  ];
  for (const [name, make] of claims) test(`refuses a sign-in ${name}`, async () => refused((await signIn(await make())).response, 403, "sign_in"));
  test("refuses requests from other sites, and other methods", async () => {
    for (const origin of ["https://example.com", "https://compass-official.pages.dev", null]) await refused(await send({ credential: await credential() }, { origin }), 403, "sign_in");
    assert.equal((await send(null, { method: "GET" })).status, 405);
  });
  test("names a missing setting, never its value", async () => {
    for (const name of ["ADMIN_EMAIL", "GA4_SERVICE_ACCOUNT"] as const) {
      const { [name]: _, ...rest } = env;
      const before = env;
      env = rest;
      const { response } = await signIn();
      assert.deepEqual([response.status, await response.json()], [503, { error: "not_configured", detail: name }]);
      env = before;
    }
    env.GA4_SERVICE_ACCOUNT = "not the key";
    assert.deepEqual(await (await signIn()).response.json(), { error: "ga4_key", detail: "GA4_SERVICE_ACCOUNT" });
  });
  test("signing out ends the cookie", async () => {
    assert.match((await send(null, { method: "DELETE" })).headers.get("Set-Cookie")!, /^__Secure-admin=; Path=\/admin; Max-Age=0; HttpOnly; Secure; SameSite=Strict$/);
  });
});

describe("reports", () => {
  test("are passed on with the read-only service account, whose token is asked for once", async () => {
    const { cookie } = await signIn();
    ga4 = () => new Response('{"reports":[{"rowCount":7}]}');
    for (let turn = 0; turn < 2; turn += 1) {
      const response = await send({ requests: [{ metrics: [] }] }, { cookie: `a=b; ${cookie}` });
      assert.deepEqual([response.status, await response.json(), response.headers.get("Cache-Control")], [200, { reports: [{ rowCount: 7 }] }, "private, no-store"]);
    }
    const tokens = calls.filter(({ url }) => url.endsWith("/token"));
    assert.equal(tokens.length, 1);
    const [head, body, signature] = String((tokens[0].init!.body as URLSearchParams).get("assertion")).split(".");
    assert.equal(JSON.parse(Buffer.from(body, "base64url").toString()).scope, "https://www.googleapis.com/auth/analytics.readonly");
    assert(await crypto.subtle.verify(algorithm.name, service.publicKey, Buffer.from(signature, "base64url"), Buffer.from(`${head}.${body}`)));
    const asked = calls.filter(({ url }) => url.includes("analyticsdata"));
    assert.deepEqual(asked.map(({ init }) => [init!.body, (init!.headers as Record<string, string>).Authorization]), Array(2).fill(['{"requests":[{"metrics":[]}]}', "Bearer ga4-token"]));
  });

  test("need a session that this site made and that is still good", async () => {
    const { cookie } = await signIn();
    const [name, value] = [cookie.slice(0, cookie.indexOf("=")), cookie.slice(cookie.indexOf("=") + 1)];
    const [until, signature] = value.split(".");
    for (const bad of ["", `${name}=`, `${name}=${until}`, `${name}=${until}.`, `${name}=${until}.%%%`, `${name}=${Number(until) + 1}.${signature}`, `${name}=${until}.${signature.slice(0, -4)}AAAA`, `other=${value}`]) await refused(await send({ requests: [{}] }, { cookie: bad }), 401, "signed_out");
    mock.timers.enable({ apis: ["Date"], now: Date.now() + 31 * 24 * 60 * 60 * 1000 });
    await refused(await send({ requests: [{}] }, { cookie }), 401, "signed_out");
    mock.timers.reset();
    // Replacing either setting ends every session.
    const before = { ...env };
    env = { ...before, GA4_SERVICE_ACCOUNT: await accountFor(stranger) };
    await refused(await send({ requests: [{}] }, { cookie }), 401, "signed_out");
    env = { ...before, ADMIN_EMAIL: "new@example.com" };
    await refused(await send({ requests: [{}] }, { cookie }), 401, "signed_out");
    env = {};
    await refused(await send({ requests: [{}] }), 401, "signed_out");
    assert.equal(asksGa4(), 0);
  });

  test("are refused when malformed or too many", async () => {
    const { cookie } = await signIn();
    for (const body of ["nonsense", "null", {}, { requests: [] }, { requests: "x" }, { requests: Array(6).fill({}) }, { requests: ["x".repeat(100_001)] }]) await refused(await send(body, { cookie }), 400, "ga4");
    assert.equal(asksGa4(), 0);
  });

  for (const [name, answer, expected] of [
    ["the account may not view the property", [403, { status: "PERMISSION_DENIED" }], ["ga4_permission", "403 PERMISSION_DENIED"]],
    ["the API is off", [403, { status: "PERMISSION_DENIED", details: [{}, { reason: "SERVICE_DISABLED" }] }], ["ga4_disabled", "403 PERMISSION_DENIED SERVICE_DISABLED"]],
    ["the quota is used up", [429, { status: "RESOURCE_EXHAUSTED" }], ["ga4_busy", "429 RESOURCE_EXHAUSTED"]],
    ["GA4 refuses the request", [400, { status: "INVALID_ARGUMENT" }], ["ga4", "400 INVALID_ARGUMENT"]]
  ] as [string, [number, unknown], [string, string]][]) test(`tell apart that ${name}`, async () => {
    const { cookie } = await signIn();
    ga4 = () => Response.json({ error: answer[1] }, { status: answer[0] });
    const response = await send({ requests: [{}] }, { cookie });
    assert.deepEqual([response.status, await response.json()], [502, { error: expected[0], detail: expected[1] }]);
  });

  test("tell that Google no longer takes the key", async () => {
    env.GA4_SERVICE_ACCOUNT = await accountFor(stranger);
    const { cookie } = await signIn();
    token = () => Response.json({ error: "invalid_grant" }, { status: 400 });
    assert.deepEqual(await (await send({ requests: [{}] }, { cookie })).json(), { error: "ga4_key", detail: "400 invalid_grant" });
  });
});
