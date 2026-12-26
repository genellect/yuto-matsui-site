import { GA4_PROPERTY_ID } from "./metrics.ts";
import type { Report } from "./collect.ts";

// Reads the existing GA4 property as whoever signs in with Google. There is no key and no server:
// Google issues a one-hour, read-only token to this page, and GA4 answers only to accounts that
// can already view the property. See docs/admin/metrics.md.

const SCRIPT = "https://accounts.google.com/gsi/client";
const SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
const REPORTS_ENDPOINT = `https://analyticsdata.googleapis.com/v1beta/properties/${GA4_PROPERTY_ID}:batchRunReports`;
const REPORTS_PER_BATCH = 5;
/** GA4 allows 10 concurrent requests per property; two batches stay within it however they are counted. */
const PARALLEL_BATCHES = 2;
const TOKEN_KEY = "admin-google-token";

export type GoogleErrorCode = "not_configured" | "popup" | "cancelled" | "signed_out" | "ga4_permission" | "ga4_disabled" | "ga4_busy" | "ga4" | "offline";
export class GoogleError extends Error {
  readonly code: GoogleErrorCode;
  /** What Google itself answered, such as "403 PERMISSION_DENIED". Shown as is, to trace a failure from the screen. */
  readonly detail: string;
  constructor(code: GoogleErrorCode, detail = "") {
    super(code);
    this.code = code;
    this.detail = detail;
  }
}

type TokenAnswer = { access_token?: string; expires_in?: number | string; error?: string };
type OAuth2 = {
  initTokenClient(options: { client_id: string; scope: string; callback(answer: TokenAnswer): void; error_callback(error: { type?: string }): void }): { requestAccessToken(options?: { prompt?: string }): void };
  hasGrantedAllScopes(answer: TokenAnswer, scope: string): boolean;
  revoke(token: string, done?: () => void): void;
};
const oauth2 = () => (window as Window & { google?: { accounts?: { oauth2?: OAuth2 } } }).google?.accounts?.oauth2;

/** Loads Google's sign-in script ahead of the click: a pop-up may only open straight from one. */
export function prepareSignIn() {
  if (oauth2() || document.querySelector(`script[src="${SCRIPT}"]`)) return;
  const script = document.createElement("script");
  script.src = SCRIPT;
  script.async = true;
  document.head.appendChild(script);
}

// The token stays in this tab and is gone when the tab closes or the hour is over.
export function currentToken(): string | null {
  try {
    const { token, until } = JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? "{}") as { token?: string; until?: number };
    return token && until && until > Date.now() ? token : null;
  } catch {
    return null;
  }
}
export function forgetToken() {
  try { sessionStorage.removeItem(TOKEN_KEY); } catch { /* nothing was kept */ }
}

/** Must be called directly from a click. */
export function signIn(clientId: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!clientId) return reject(new GoogleError("not_configured"));
    const google = oauth2();
    if (!google) return reject(new GoogleError("offline", "accounts.google.com"));
    google.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (answer) => {
        if (answer.error || !answer.access_token) return reject(new GoogleError("cancelled", answer.error ?? "no_token"));
        // Google lets people untick a permission and still finish.
        if (!google.hasGrantedAllScopes(answer, SCOPE)) return reject(new GoogleError("ga4_permission", "analytics.readonly"));
        // Ends a minute early, so that a load never starts with a token about to expire.
        const until = Date.now() + (Number(answer.expires_in ?? 0) - 60) * 1000;
        try { sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token: answer.access_token, until })); } catch { /* asks again after a reload */ }
        resolve(answer.access_token);
      },
      error_callback: ({ type }) => reject(new GoogleError(type === "popup_failed_to_open" ? "popup" : "cancelled", type))
    }).requestAccessToken({ prompt: "" });
  });
}

export function signOut() {
  const token = currentToken();
  forgetToken();
  if (token) oauth2()?.revoke(token);
}

export async function runReports(token: string, requests: unknown[]): Promise<Report[]> {
  const batches = Array.from({ length: Math.ceil(requests.length / REPORTS_PER_BATCH) }, (_, index) => requests.slice(index * REPORTS_PER_BATCH, (index + 1) * REPORTS_PER_BATCH));
  const results: Report[][] = [];
  let next = 0;
  const work = async () => {
    while (next < batches.length) {
      const index = next++;
      const response = await fetch(REPORTS_ENDPOINT, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ requests: batches[index] })
      }).catch(() => { throw new GoogleError("offline", "analyticsdata.googleapis.com"); });
      const body = await response.json().catch(() => ({})) as { reports?: Report[]; error?: { status?: string; details?: { reason?: string }[] } };
      const reason = body.error?.details?.find((entry) => entry.reason)?.reason;
      const detail = [response.status, body.error?.status, reason].filter(Boolean).join(" ");
      if (response.status === 401) throw new GoogleError("signed_out", detail);
      if (response.status === 429) throw new GoogleError("ga4_busy", detail);
      if (response.status === 403) throw new GoogleError(reason === "SERVICE_DISABLED" ? "ga4_disabled" : "ga4_permission", detail);
      if (!response.ok || body.reports?.length !== batches[index].length) throw new GoogleError("ga4", detail);
      results[index] = body.reports;
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_BATCHES }, work));
  return results.flat();
}
