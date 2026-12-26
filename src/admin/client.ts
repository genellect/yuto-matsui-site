import type { Report } from "./collect.ts";

// What the admin page asks of Google (who is this?) and of its own Function (functions/admin/api.ts).

const SCRIPT = "https://accounts.google.com/gsi/client";
const ENDPOINT = "/admin/api";
const REPORTS_PER_BATCH = 5;
/** GA4 allows 10 concurrent requests per property; two batches stay within it however they are counted. */
const PARALLEL_BATCHES = 2;

export type AdminErrorCode = "not_configured" | "sign_in" | "not_allowed" | "signed_out" | "ga4_key" | "ga4_permission" | "ga4_disabled" | "ga4_busy" | "ga4" | "offline";
export class AdminError extends Error {
  readonly code: AdminErrorCode;
  /** What was answered, such as "403 PERMISSION_DENIED". Shown as is, to trace a failure from the screen. */
  readonly detail: string;
  constructor(code: AdminErrorCode, detail = "") {
    super(code);
    this.code = code;
    this.detail = detail;
  }
}

async function ask(method: "POST" | "DELETE", body?: unknown): Promise<Record<string, unknown>> {
  const response = await fetch(ENDPOINT, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) })
    .catch(() => { throw new AdminError("offline"); });
  const answer = await response.json().catch(() => null) as Record<string, unknown> | null;
  if (response.ok && answer) return answer;
  throw new AdminError((answer?.error as AdminErrorCode) ?? "ga4", String(answer?.detail ?? response.status));
}

export const openSession = (credential: string) => ask("POST", { credential });
export const closeSession = () => ask("DELETE");

export async function runReports(requests: unknown[]): Promise<Report[]> {
  const batches = Array.from({ length: Math.ceil(requests.length / REPORTS_PER_BATCH) }, (_, index) => requests.slice(index * REPORTS_PER_BATCH, (index + 1) * REPORTS_PER_BATCH));
  const results: Report[][] = [];
  let next = 0;
  const work = async () => {
    while (next < batches.length) {
      const index = next++;
      const { reports } = await ask("POST", { requests: batches[index] }) as { reports?: Report[] };
      if (reports?.length !== batches[index].length) throw new AdminError("ga4", "incomplete");
      results[index] = reports;
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_BATCHES }, work));
  return results.flat();
}

type Identity = {
  initialize(options: { client_id: string; callback(answer: { credential: string }): void }): void;
  renderButton(parent: HTMLElement, options: Record<string, string | number>): void;
};
const identity = () => (window as Window & { google?: { accounts?: { id?: Identity } } }).google?.accounts?.id;

/** Google draws its own button. It asks only who the person is, so Google shows no warning. */
export async function drawSignIn(parent: HTMLElement, clientId: string, onCredential: (credential: string) => void) {
  if (!identity()) await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    script.onload = resolve;
    script.onerror = () => reject(new AdminError("offline", "accounts.google.com"));
    document.head.appendChild(script);
  });
  const google = identity();
  if (!google) throw new AdminError("offline", "accounts.google.com");
  google.initialize({ client_id: clientId, callback: ({ credential }) => onCredential(credential) });
  google.renderButton(parent, { type: "standard", theme: "outline", size: "large", text: "signin_with", shape: "rectangular", locale: "ja", width: 240 });
}
