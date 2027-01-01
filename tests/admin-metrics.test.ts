import { afterEach, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { collect, type Report } from "../src/admin/collect.ts";
import { AdminError, runReports } from "../src/admin/client.ts";
import { lastRecorded, rangeOf, rankPages, sites, todayInTokyo, warningsFor, type AdminMetrics, type CountryScope } from "../src/admin/metrics.ts";
import { sampleMetrics } from "../src/admin/sample.ts";
import { answerFrom, type Visit } from "./support/fake-ga4.ts";

// No test reaches Google: reports are answered from invented visits.
const NOW = new Date("2027-01-20T03:00:00Z");

describe("the numbers", () => {
  let asked: any[] = [];
  const load = (visits: Visit[], country: CountryScope = "jp") => collect(async (requests) => {
    asked = requests;
    return requests.map(answerFrom(visits)) as Report[];
  }, NOW, country);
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
    assert.equal(lastRecorded(metrics.sites.cytellect.visitors, metrics.firstDay), null);
  });

  test("the LP's buttons into the demo are not counted as using it", async () => {
    const metrics = await load([
      { ...app, event: "demo_step_click", path: "/", person: "a", day: "2027-01-19" },
      { ...app, event: "demo_step_click", path: "/demo", person: "b", day: "2027-01-19" },
      { ...app, event: "page_view", path: "/demo", person: "b", day: "2027-01-19" },
      { ...app, event: "page_view", path: "/demo", person: "c", day: "2027-01-19" },
      { ...app, event: "page_view", path: "/", person: "a", day: "2027-01-19" }
    ]);
    const { visitors, "demo-use": use } = metrics.sites.cytellect;
    const open = metrics.pages.cytellect.find(({ path }) => path === "/demo")!;
    assert.deepEqual([visitors.people.d1, open.people.d1, use.people.d1], [3, 2, 1]);
  });

  test("a person following two links of one trigger is one person", async () => {
    const click = (link: string, person = "a") => ({ host: "yuto-matsui.com", event: "click", link, person, day: "2027-01-19" });
    const metrics = await load([click("https://github.com/genellect"), click("https://github.com/genellect/cytellect"), click("https://github.com/other"), click("https://cytellect.app/", "b")]);
    assert.equal(metrics.sites.portfolio.github.people.d7, 1);
    assert.equal(metrics.sites.portfolio.cytellect.people.d7, 1);
    assert.equal(metrics.sites.portfolio.topos.people.d7, 0);
  });

  test("a link is counted only for the site it belongs to", async () => {
    const click = (host: string, link: string, person: string) => ({ host, event: "click", link, person, day: "2027-01-19" });
    const metrics = await load([
      click("yuto-matsui.com", "https://github.com/genellect", "a"),
      // The same links clicked elsewhere, and a link no trigger of the site names.
      click("cytellect.app", "https://github.com/genellect", "b"), click("compass-official.pages.dev", "https://github.com/genellect", "c"),
      click("yuto-matsui.com", "https://protopedia.net/prototype/1", "a")
    ]);
    const clicked = (id: "portfolio" | "cytellect") => Object.entries(metrics.sites[id]).filter(([, { people }]) => people.d1).map(([name, { people }]) => `${name} ${people.d1}`);
    assert.deepEqual(clicked("portfolio"), ["github 1"]);
    assert.deepEqual(clicked("cytellect"), []);
  });

  test("every recorded page is listed by itself, a person counting once on each", async () => {
    const view = (path: string, person: string, day: string, host = "yuto-matsui.com") => ({ host, event: "page_view", path, person, day });
    const metrics = await load([
      view("/", "a", "2027-01-19"), view("/", "a", "2027-01-18"), view("/", "b", "2027-01-10"), view("/contact/", "a", "2027-01-19"), view("/en/", "c", "2027-01-12"), view("/en/", "d", "2027-01-11"),
      view("(not set)", "e", "2027-01-19"), { ...view("/en/", "a", "2027-01-19"), event: "scroll" },
      view("/plan", "a", "2026-10-20", "cytellect.vercel.app"), view("/plan", "b", "2026-11-20", "cytellect.app")
    ]);
    const { portfolio, cytellect } = metrics.pages;
    assert.deepEqual(portfolio.map(({ path, people }) => [path, people.d1, people.d7, people.d30, people.all]), [["/", 1, 1, 2, 2], ["/contact/", 1, 1, 1, 1], ["/en/", 0, 0, 2, 2]]);
    assert.deepEqual([portfolio[2].previous.d7, portfolio[2].previous.all], [2, null]);
    assert.equal(portfolio[0].daily.length, metrics.sites.portfolio.visitors.daily.length);
    assert.deepEqual(portfolio[0].daily.slice(-3), [0, 1, 1]);
    // People on two pages are in both, so the pages are not a sum of the visitors.
    assert.equal(metrics.sites.portfolio.visitors.people.d1, 2);
    assert.deepEqual(cytellect.map(({ path, people }) => [path, people.d90, people.all]), [["/plan", 1, 2]]);
    assert.deepEqual((await load([view("/", "a", "2027-01-19")])).pages.cytellect, []);
    assert.deepEqual(rankPages(portfolio, "d30").map(({ path }) => path), ["/", "/en/", "/contact/"]);
    assert.deepEqual(rankPages(portfolio, "d1").map(({ path }) => path), ["/", "/contact/", "/en/"]);
  });

  test("Cytellect's former address counts; Preview hosts and COMPASS do not", async () => {
    const metrics = await load([
      { host: "cytellect.vercel.app", event: "page_view", person: "old", day: "2026-10-28" }, { ...app, event: "page_view", person: "new", day: "2026-11-20" },
      { host: "x.yuto-matsui-site.pages.dev", event: "page_view", person: "p", day: "2026-11-20" },
      { host: "compass-official.pages.dev", event: "page_view", person: "c", day: "2027-01-19" }
    ]);
    assert.deepEqual(Object.keys(metrics.sites), ["portfolio", "cytellect"]);
    assert.equal(metrics.sites.cytellect.visitors.people.d90, 2);
    assert.equal(metrics.sites.portfolio.visitors.people.all, 0);
  });

  test("days before an event existed are not measured, rather than zero", async () => {
    const metrics = await load([{ ...app, event: "page_view", person: "a", day: "2026-10-25" }]);
    const { previous, daily } = metrics.sites.cytellect.contact;
    assert.deepEqual(previous, { d1: 0, d7: 0, d30: 0, d90: null, all: null });
    assert.deepEqual(daily.slice(0, 8), [null, null, null, null, null, null, 0, 0]);
    assert.equal(metrics.sites.cytellect.store.previous.d90, 0);
  });

  test("Japan only, or every country with countries in place of regions", async () => {
    const visits = [{ ...app, event: "page_view", person: "a", day: "2027-01-19", region: "Tokyo" }, { ...app, event: "page_view", person: "b", day: "2027-01-19", country: "United States", region: "Ohio" }];
    const japan = await load(visits);
    assert.deepEqual([japan.country, japan.sites.cytellect.visitors.people.d1], ["jp", 1]);
    assert.deepEqual(japan.attributes.cytellect.region.d1, [{ value: "Tokyo", people: 1 }]);
    const metrics = await load(visits, "all");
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
    assert.deepEqual(metrics.attributes.portfolio.region.all, []);
  });

  test("the reports stay within what GA4 allows in one request", async () => {
    await load([]);
    assert(asked.length <= 60, `${asked.length} reports`);
    assert(asked.every((request) => request.dateRanges.length <= 4));
  });
});

test("the sample could be a real answer: no period has more people than its days together", () => {
  const sample = sampleMetrics(NOW);
  const sum = (days: (number | null)[]) => days.reduce<number>((total, day) => total + (day ?? 0), 0);
  for (const { id } of sites) for (const { people, previous, daily } of [...Object.values(sample.sites[id]), ...sample.pages[id]]) {
    assert.equal(people.d1, daily.at(-1));
    for (const [period, days] of [["d7", 7], ["d30", 30], ["d90", 90]] as const) {
      assert(people[period] <= sum(daily.slice(-days)));
      assert((previous[period] ?? 0) <= sum(daily.slice(-2 * days, -days)));
    }
  }
});

describe("asking the Function", () => {
  const realFetch = globalThis.fetch;
  const echo = (requests: unknown[]) => Response.json({ reports: requests.map((request) => ({ request })) });
  let sent: { url: string; requests: unknown[] }[] = [];
  let running = 0;
  let most = 0;
  let respond: (requests: unknown[]) => Response = echo;
  beforeEach(() => {
    sent = []; running = 0; most = 0; respond = echo;
    globalThis.fetch = async (input, init) => {
      const { requests } = JSON.parse(String(init!.body)) as { requests: unknown[] };
      sent.push({ url: String(input), requests });
      most = Math.max(most, ++running);
      await new Promise((resolve) => setTimeout(resolve, 5 * (sent.length % 3)));
      running -= 1;
      return respond(requests);
    };
  });
  afterEach(() => { globalThis.fetch = realFetch; });

  test("goes in batches of five, two at a time, and keeps the order", async () => {
    const answers = await runReports(Array.from({ length: 23 }, (_, index) => index)) as unknown as { request: number }[];
    assert.deepEqual(answers.map(({ request }) => request), Array.from({ length: 23 }, (_, index) => index));
    assert.deepEqual(sent.map(({ requests }) => requests.length).sort(), [3, 5, 5, 5, 5]);
    assert.equal(most, 2);
    assert(sent.every(({ url }) => url === "/admin/api"));
  });

  for (const [name, code, detail, answer] of [
    ["a refusal", "ga4_permission", "403 PERMISSION_DENIED", () => Response.json({ error: "ga4_permission", detail: "403 PERMISSION_DENIED" }, { status: 502 })],
    ["an answer without reports", "ga4", "incomplete", () => Response.json({})],
    ["an answer that is not JSON", "ga4", "200", () => new Response("<html>")],
    ["no connection", "offline", "", () => { throw new TypeError("Failed to fetch"); }]
  ] as [string, string, string, () => Response][]) test(`${name} is told apart`, async () => {
    respond = answer;
    await assert.rejects(runReports([1]), (problem) => problem instanceof AdminError && problem.code === code && problem.detail === detail);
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

  const metrics = (last: Partial<Record<string, string | null>>) => ({
    today: "2027-01-20", firstDay: "2027-01-01",
    sites: Object.fromEntries(sites.map(({ id }) => {
      const day = id in last ? last[id] : "2027-01-19";
      return [id, { visitors: { daily: Array.from({ length: 19 }, (_, index) => (day && index < Number(day.slice(8)) ? 1 : 0)) } }];
    }))
  }) as unknown as AdminMetrics;
  const ids = (value: AdminMetrics) => warningsFor(value).map(({ id }) => id);
  test("a site is silent only after its own number of days", () => {
    assert.deepEqual(ids(metrics({})), []);
    assert.deepEqual(ids(metrics({ portfolio: "2027-01-18", cytellect: "2027-01-14" })), []);
    assert.deepEqual(ids(metrics({ portfolio: "2027-01-17", cytellect: "2027-01-13" })), ["portfolio", "cytellect"]);
    assert.deepEqual(ids(metrics({ cytellect: null })), ["cytellect"]);
  });
});
