import { GA4_PROPERTY_ID } from "../../src/admin/metrics.ts";
import type { AdminErrorCode } from "../../src/admin/client.ts";
import { ADMIN_GOOGLE_CLIENT_ID } from "../../src/site.ts";

// The only door between /admin/ and GA4. Google sign-in proves who is asking and nothing else; the
// owner alone gets a session, and with one this Function forwards read-only report requests to one
// GA4 property. The page does the counting (src/admin/collect.ts). See docs/admin/metrics.md.

const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_KEYS = "https://www.googleapis.com/oauth2/v3/certs";
const REPORTS_ENDPOINT = `https://analyticsdata.googleapis.com/v1beta/properties/${GA4_PROPERTY_ID}:batchRunReports`;
const TIMEOUT_MS = 20_000;
const MAX_BODY = 100_000;
const REPORTS_PER_BATCH = 5;
const COOKIE = "__Secure-admin";
const SESSION_SECONDS = 30 * 24 * 60 * 60;
/** A sign-in is used at once; an older one is a copy. */
const SIGN_IN_SECONDS = 10 * 60;

export type AdminEnv = {
  /** The one Google account that may enter. */
  ADMIN_EMAIL?: string;
  /** The service account's JSON key, as downloaded. */
  GA4_SERVICE_ACCOUNT?: string;
};
type Account = { client_email: string; private_key: string };

class Failure extends Error {
  readonly code: AdminErrorCode;
  readonly status: number;
  readonly detail: string;
  constructor(code: AdminErrorCode, status: number, detail = "") {
    super(code);
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}

const safeHeaders = { "Cache-Control": "private, no-store", "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff" };
const respond = (body: unknown, status: number, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...safeHeaders, ...extra } });

const encoder = new TextEncoder();
const RSA = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" } as const;
const fromBase64 = (value: string) => Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (character) => character.charCodeAt(0));
const toBase64Url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const decodePart = (part: string): Record<string, unknown> => JSON.parse(new TextDecoder().decode(fromBase64(part)));

function settings(env: AdminEnv) {
  const email = env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!email) throw new Failure("not_configured", 503, "ADMIN_EMAIL");
  if (!env.GA4_SERVICE_ACCOUNT?.trim()) throw new Failure("not_configured", 503, "GA4_SERVICE_ACCOUNT");
  try {
    const account = JSON.parse(env.GA4_SERVICE_ACCOUNT) as Account;
    if (typeof account.client_email === "string" && typeof account.private_key === "string") return { email, account };
  } catch { /* reported below, without the value */ }
  throw new Failure("ga4_key", 503, "GA4_SERVICE_ACCOUNT");
}
type Settings = ReturnType<typeof settings>;

/** Returns the account's address, if Google signed this sign-in for this site just now. */
async function verifySignIn(credential: string, now: Date) {
  try {
    const parts = credential.split(".");
    const [header, claims] = [decodePart(parts[0]), decodePart(parts[1])];
    const seconds = now.getTime() / 1000;
    if (
      parts.length === 3 &&
      header.alg === "RS256" &&
      (claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com") &&
      claims.aud === ADMIN_GOOGLE_CLIENT_ID &&
      typeof claims.exp === "number" && claims.exp > seconds &&
      typeof claims.iat === "number" && Math.abs(seconds - claims.iat) < SIGN_IN_SECONDS &&
      claims.email_verified === true && typeof claims.email === "string"
    ) {
      const response = await fetch(GOOGLE_KEYS, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      const { keys } = await response.json() as { keys: (JsonWebKey & { kid?: string })[] };
      const jwk = keys.find(({ kid }) => kid === header.kid);
      if (jwk) {
        const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e }, RSA, false, ["verify"]);
        if (await crypto.subtle.verify(RSA.name, key, fromBase64(parts[2]), encoder.encode(`${parts[0]}.${parts[1]}`))) return claims.email.toLowerCase();
      }
    }
  } catch { /* unreadable is as good as unsigned */ }
  throw new Failure("sign_in", 403);
}

/**
 * Signs sessions with a key made from both settings, so that replacing either one ends every
 * session and there is no third secret to look after.
 */
const sessionKey = ({ email, account }: Settings) =>
  crypto.subtle.digest("SHA-256", encoder.encode(`admin-session\n${email}\n${account.private_key}`))
    .then((secret) => crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]));

const cookie = (value: string, seconds: number) => ({ "Set-Cookie": `${COOKIE}=${value}; Path=/admin; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Strict` });

async function openSession(known: Settings, now: Date) {
  const until = String(Math.floor(now.getTime() / 1000) + SESSION_SECONDS);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", await sessionKey(known), encoder.encode(until)));
  return cookie(`${until}.${toBase64Url(signature)}`, SESSION_SECONDS);
}

async function requireSession(request: Request, env: AdminEnv, now: Date) {
  const value = request.headers.get("Cookie")?.split(/;\s*/).find((entry) => entry.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  const [until, signature] = value?.split(".") ?? [];
  if (!until || !signature || !(Number(until) > now.getTime() / 1000)) throw new Failure("signed_out", 401);
  const known = settings(env);
  const valid = await sessionKey(known).then((key) => crypto.subtle.verify("HMAC", key, fromBase64(signature), encoder.encode(until))).catch(() => false);
  if (!valid) throw new Failure("signed_out", 401);
  return known;
}

/** Kept while this instance lives: one load of the page asks many times. */
let kept: { privateKey: string; token: string; until: number } | undefined;

/** Exchanges the service account key for a read-only GA4 token. */
async function analyticsToken({ account }: Settings, now: Date) {
  if (kept && kept.privateKey === account.private_key && kept.until > now.getTime()) return kept.token;
  let key: CryptoKey;
  try {
    key = await crypto.subtle.importKey("pkcs8", fromBase64(account.private_key.replace(/-----[A-Z ]+-----|\s/g, "")), RSA, false, ["sign"]);
  } catch {
    throw new Failure("ga4_key", 503, "private_key");
  }
  const issued = Math.floor(now.getTime() / 1000);
  const part = (value: unknown) => toBase64Url(encoder.encode(JSON.stringify(value)));
  const unsigned = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iss: account.client_email, scope: "https://www.googleapis.com/auth/analytics.readonly", aud: TOKEN_ENDPOINT, iat: issued, exp: issued + 3600 })}`;
  const signature = new Uint8Array(await crypto.subtle.sign(RSA.name, key, encoder.encode(unsigned)));
  const response = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${toBase64Url(signature)}` }),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  const answer = await response.json().catch(() => ({})) as { access_token?: string; expires_in?: number; error?: string };
  // Google refuses a deleted or disabled key here.
  if (!response.ok || !answer.access_token) throw new Failure("ga4_key", 502, `${response.status} ${answer.error ?? ""}`.trim());
  kept = { privateKey: account.private_key, token: answer.access_token, until: now.getTime() + ((answer.expires_in ?? 0) - 60) * 1000 };
  return answer.access_token;
}

async function reports(known: Settings, requests: unknown[], now: Date) {
  const response = await fetch(REPORTS_ENDPOINT, {
    method: "POST",
    headers: { Authorization: `Bearer ${await analyticsToken(known, now)}`, "Content-Type": "application/json" },
    body: JSON.stringify({ requests }),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  // Passed on unread: the page does the counting.
  if (response.ok) return new Response(response.body, { headers: safeHeaders });
  const { error } = await response.json().catch(() => ({})) as { error?: { status?: string; details?: { reason?: string }[] } };
  const reason = error?.details?.find((entry) => entry.reason)?.reason;
  const code = response.status === 429 ? "ga4_busy" : response.status !== 403 ? "ga4" : reason === "SERVICE_DISABLED" ? "ga4_disabled" : "ga4_permission";
  throw new Failure(code, 502, [response.status, error?.status, reason].filter(Boolean).join(" "));
}

export async function onRequest({ request, env }: { request: Request; env: AdminEnv }): Promise<Response> {
  try {
    if (request.method !== "POST" && request.method !== "DELETE") return respond({ error: "method" }, 405, { Allow: "POST, DELETE" });
    if (request.headers.get("Origin") !== new URL(request.url).origin) throw new Failure("sign_in", 403, "origin");
    if (request.method === "DELETE") return respond({}, 200, cookie("", 0));

    const text = await request.text();
    let body: { credential?: unknown; requests?: unknown } | null = null;
    try { body = text.length <= MAX_BODY ? JSON.parse(text) : null; } catch { /* refused below */ }
    const now = new Date();
    if (typeof body?.credential === "string") {
      const known = settings(env);
      if (await verifySignIn(body.credential, now) !== known.email) throw new Failure("not_allowed", 403);
      return respond({}, 200, await openSession(known, now));
    }
    const known = await requireSession(request, env, now);
    if (!Array.isArray(body?.requests) || !body.requests.length || body.requests.length > REPORTS_PER_BATCH) return respond({ error: "ga4", detail: "request" }, 400);
    return await reports(known, body.requests, now);
  } catch (problem) {
    const failure = problem instanceof Failure ? problem : new Failure("ga4", 502, problem instanceof Error ? problem.name : "");
    if (failure.code !== "signed_out") console.error("admin", failure.code, failure.detail);
    return respond({ error: failure.code, detail: failure.detail }, failure.status);
  }
}
