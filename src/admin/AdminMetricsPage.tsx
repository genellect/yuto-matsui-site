"use client";

import { Fragment, useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import {
  MEASUREMENT_FIXED_ON,
  PAGE_ROWS,
  addDays,
  attributes,
  daysBetween,
  lastRecorded,
  periodIds,
  periods,
  rangeOf,
  rankPages,
  sites,
  stages,
  visitors,
  warningsFor,
  type AdminMetrics,
  type Attribute,
  type CountryScope,
  type Period,
  type Site,
  type Stage,
  type TriggerMetrics
} from "./metrics";
import { attributeLabel } from "./attribute-labels";
import { collect } from "./collect";
import { AdminError, closeSession, drawSignIn, openSession, runReports, type AdminErrorCode } from "./client";
import ui from "./admin.module.css";

// Copy on this page is labels and values, read by one person who knows what they mean.
// Explanations belong in docs/systems/analytics.md, which lists these errors with their fixes.
const errors: Record<AdminErrorCode, string> = {
  not_configured: "サーバーの設定が未登録",
  sign_in: "ログインの失敗",
  not_allowed: "許可されていないアカウント",
  signed_out: "ログインの期限切れ",
  ga4_key: "GA4の鍵が無効",
  ga4_permission: "GA4の閲覧権限なし",
  ga4_disabled: "Google Analytics Data API が無効",
  ga4_busy: "GA4の利用上限",
  ga4: "GA4の取得エラー",
  offline: "接続エラー"
};

const shortDay = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
const fullDay = (day: string) => `${day.slice(0, 4)}/${shortDay(day)}`;
/** The year is written on both ends only where it changes. */
const span = ({ start, end }: { start: string; end: string }) => start === end ? fullDay(start) : `${fullDay(start)}〜${start.slice(0, 4) === end.slice(0, 4) ? shortDay(end) : fullDay(end)}`;
const signed = (value: number) => (value > 0 ? `+${value}` : value < 0 ? `−${-value}` : "±0");

/** The last answers, kept in this browser so that the page opens with numbers on it. The number goes up with the shape of the answer. */
const saved = {
  key: (country: CountryScope) => `admin-metrics-5-${country}`,
  read(country: CountryScope): Loaded | undefined {
    try { return JSON.parse(localStorage.getItem(saved.key(country)) ?? "null") ?? undefined; } catch { return undefined; }
  },
  write(country: CountryScope, loaded: Loaded) {
    try { localStorage.setItem(saved.key(country), JSON.stringify(loaded)); } catch { /* only a head start */ }
  },
  clear() {
    // Answers of earlier shapes are numbers too.
    try { for (const key of Object.keys(localStorage)) if (key.startsWith("admin-metrics-")) localStorage.removeItem(key); } catch { /* nothing was kept */ }
  }
};
type Loaded = { metrics: AdminMetrics; at: number };

/** Two people must not fill the chart, so its height stands for at least this many. */
const LEAST_CHART_HEIGHT = 5;
/** Bars up to a month; beyond that single days are too thin to be bars. */
const MOST_BARS = 31;

/** People per day over the chosen period. The table under each site carries the same values. */
function Days({ metrics, days }: { metrics: TriggerMetrics; days: string[] }) {
  const [shown, setShown] = useState<number | null>(null);
  const values = metrics.daily.slice(-days.length);
  if (days.length === 1) return null;
  if (values.every((value) => value === null)) return <span className={ui.muted}>{shortDay(MEASUREMENT_FIXED_ON)}〜</span>;
  const highest = Math.max(LEAST_CHART_HEIGHT, ...values.map((value) => value ?? 0));
  const width = 100 / values.length;
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const { left, width: total } = event.currentTarget.getBoundingClientRect();
    setShown(Math.min(values.length - 1, Math.max(0, Math.floor(((event.clientX - left) / total) * values.length))));
  };
  const area = values.map((value, index) => `L${index * width} ${100 - ((value ?? 0) / highest) * 100} L${(index + 1) * width} ${100 - ((value ?? 0) / highest) * 100}`).join(" ");
  const active = shown !== null && shown < values.length ? shown : null;
  return (
    <div className={ui.days} aria-hidden="true" onPointerMove={point} onPointerDown={point} onPointerLeave={() => setShown(null)}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        {values.length > MOST_BARS
          ? <path d={`M0 100 ${area} L100 100 Z`} />
          : values.map((value, index) => value ? <rect key={days[index]} x={index * width + width * 0.09} y={100 - (value / highest) * 100} width={width * 0.82} height={(value / highest) * 100} data-shown={active === index || undefined} /> : null)}
        {active !== null && values.length > MOST_BARS ? <rect x={active * width} y="0" width={width} height="100" data-shown /> : null}
      </svg>
      {active === null ? null : (
        <span className={ui.tip} style={{ left: `${(active + 0.5) * width}%` }}>
          <strong>{values[active] === null ? "未計測" : `${values[active]}人`}</strong>
          {shortDay(days[active])}
        </span>
      )}
    </div>
  );
}

function Change({ metrics, period }: { metrics: TriggerMetrics; period: Period }) {
  const previous = metrics.previous[period];
  return previous === null ? <span className={ui.muted}>–</span> : <>{signed(metrics.people[period] - previous)}</>;
}

function LastRecord({ metrics, firstDay }: { metrics: TriggerMetrics; firstDay: string }) {
  const day = lastRecorded(metrics, firstDay);
  return day ? <>{shortDay(day)}</> : <span className={ui.muted}>なし</span>;
}

function Outlet() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 16 16 8M9.5 8H16v6.5" /></svg>;
}

/** Row centres of the three threads as shares of the figure, as in the top page's hero. */
const THREAD_ROWS = [1 / 6, 1 / 2, 5 / 6];
const MOBILE = { width: 300, height: 72 };
const DESKTOP = { width: 240, height: 240 };

/**
 * The top page's three converging lines, here one per site: records arriving in one place.
 * A site whose records have stopped has a broken line. The words beside it say the same.
 */
function Threads({ silent, arrived }: { silent: ReadonlySet<string>; arrived: boolean }) {
  const line = (site: Site, d: string) => (
    <path key={site.id} data-site={site.id} data-state={!arrived ? "waiting" : silent.has(site.id) ? "silent" : "arriving"} d={d} />
  );
  return (
    <>
      <svg className={ui.threadsAcross} data-arrived={arrived || undefined} viewBox={`0 0 ${DESKTOP.width} ${DESKTOP.height}`} preserveAspectRatio="none" aria-hidden="true">
        {sites.map((site, index) => {
          const y = THREAD_ROWS[index] * DESKTOP.height;
          return line(site, `M0 ${y} C${DESKTOP.width * 0.48} ${y} ${DESKTOP.width * 0.52} ${DESKTOP.height / 2} ${DESKTOP.width} ${DESKTOP.height / 2}`);
        })}
      </svg>
      <svg className={ui.threadsDown} data-arrived={arrived || undefined} viewBox={`0 0 ${MOBILE.width} ${MOBILE.height}`} preserveAspectRatio="none" aria-hidden="true">
        {sites.map((site, index) => {
          const x = THREAD_ROWS[index] * MOBILE.width;
          return line(site, `M${x} 0 C${x} ${MOBILE.height * 0.6} ${MOBILE.width / 2} ${MOBILE.height * 0.4} ${MOBILE.width / 2} ${MOBILE.height}`);
        })}
      </svg>
    </>
  );
}

function Attributes({ site, metrics, period }: { site: Site; metrics: AdminMetrics; period: Period }) {
  const total = metrics.sites[site.id][visitors.id].people[period];
  return (
    <div className={ui.attributes}>
      {(Object.keys(attributes) as Attribute[]).map((attribute) => {
        const rows = metrics.attributes[site.id][attribute][period];
        const heading = `${site.id}-${attribute}`;
        return (
          <section key={attribute} aria-labelledby={heading}>
            <h3 id={heading}>{attribute === "region" && metrics.country === "all" ? "国" : attributes[attribute].label}</h3>
            {rows.length ? (
              <ul>
                {rows.map(({ value, people }) => (
                  <li key={value}>
                    <span>{attributeLabel(attribute, value)}</span>
                    <b>{people}人</b>
                    <i aria-hidden="true" style={{ width: `${Math.min(100, (people / Math.max(1, total)) * 100)}%` }} />
                  </li>
                ))}
              </ul>
            ) : <p className={ui.muted}>なし</p>}
          </section>
        );
      })}
    </div>
  );
}

/** A path may be longer than its column: it breaks after a slash. */
function Path({ path }: { path: string }) {
  return path.split("/").map((part, index) => <Fragment key={index}>{index ? <>/<wbr /></> : null}{part}</Fragment>);
}

/** One row of numbers. The stage is written beside the first of its rows. */
function NumbersRow({ stage, first, label, value, total, period, days, firstDay }: {
  stage: string; first: boolean; label: ReactNode; value: TriggerMetrics; total: TriggerMetrics; period: Period; days: string[]; firstDay: string;
}) {
  const people = value.people[period];
  return (
    <tr role="row">
      <td role="cell" className={ui.stage}><span className={first ? undefined : ui.srOnly}>{stage}</span></td>
      <th role="rowheader" scope="row">{label}</th>
      <td role="cell" className={ui.people}><strong>{people}</strong>人</td>
      <td role="cell" data-label="閲覧者比" className={ui.fact}>{total.people[period] ? `${Math.round((people / total.people[period]) * 100)}%` : "–"}</td>
      <td role="cell" data-label="前期比" className={ui.fact}><Change metrics={value} period={period} /></td>
      <td role="cell" className={ui.trend}><Days metrics={value} days={days} /></td>
      <td role="cell" data-label="最終" className={ui.fact}><LastRecord metrics={value} firstDay={firstDay} /></td>
    </tr>
  );
}

function SiteSection({ site, metrics, period, onPeriod }: { site: Site; metrics: AdminMetrics; period: Period; onPeriod: (period: Period) => void }) {
  const [everyPage, setEveryPage] = useState(false);
  const values = metrics.sites[site.id];
  const total = values[visitors.id];
  const pages = rankPages(metrics.pages[site.id], period);
  const { start, end } = rangeOf(period, metrics.today, metrics.firstDay).current;
  const first = start < metrics.firstDay ? metrics.firstDay : start;
  const days = Array.from({ length: daysBetween(first, end) + 1 }, (_, index) => addDays(first, index));
  const byStage = (Object.keys(stages) as Stage[])
    .map((stage) => ({ stage, triggers: site.triggers.filter((trigger) => trigger.stage === stage) }))
    .filter(({ triggers }) => triggers.length > 0);
  const heading = `${site.id}-title`;
  const shared = { total, period, days, firstDay: metrics.firstDay };
  const columns = [
    { id: visitors.id, label: visitors.label, daily: total.daily },
    ...pages.map(({ path, daily }) => ({ id: path, label: path, daily })),
    ...site.triggers.map(({ id, label }) => ({ id, label, daily: values[id].daily }))
  ];
  return (
    <section className={ui.site} id={site.id} data-site={site.id} aria-labelledby={heading}>
      <div className={ui.shell}>
        <header className={ui.siteHead}>
          <h2 id={heading}>{site.name}</h2>
          <a className={ui.outlet} href={site.origin} target="_blank" rel="noopener noreferrer" aria-label={`${site.name}を開く`}><Outlet /></a>
          <dl className={ui.facts}>
            <div><dt>前期比</dt><dd><Change metrics={total} period={period} /></dd></div>
            <div><dt>最終記録</dt><dd><LastRecord metrics={total} firstDay={metrics.firstDay} /></dd></div>
          </dl>
          <div className={ui.overall}>
            <Days metrics={total} days={days} />
            {days.length > 1 ? <p aria-hidden="true"><span>{shortDay(days[0])}</span><span>{shortDay(end)}</span></p> : null}
          </div>
        </header>

        <div className={ui.allPeriods} role="group" aria-label={`${site.name}の閲覧者`}>
          {periodIds.map((id) => (
            <button key={id} type="button" aria-pressed={id === period} onClick={() => onPeriod(id)}>
              <span>{periods[id].label}</span>
              <b><strong>{total.people[id]}</strong>人</b>
            </button>
          ))}
        </div>

        {/* Roles are explicit because the phone layout replaces the table display values. */}
        <table className={ui.triggers} role="table" aria-labelledby={heading}>
          <thead role="rowgroup">
            <tr role="row">
              <th role="columnheader" scope="col"><span className={ui.srOnly}>段階</span></th>
              <th role="columnheader" scope="col"><span className={ui.srOnly}>項目</span></th>
              <th role="columnheader" scope="col">人数</th>
              <th role="columnheader" scope="col">閲覧者比</th>
              <th role="columnheader" scope="col">前期比</th>
              <th role="columnheader" scope="col">日別</th>
              <th role="columnheader" scope="col">最終記録</th>
            </tr>
          </thead>
          {pages.length ? (
            <tbody role="rowgroup">
              {pages.slice(0, everyPage ? undefined : PAGE_ROWS).map(({ path, ...value }, index) => (
                <NumbersRow key={path} stage="ページ" first={index === 0} label={<Path path={path} />} value={value} {...shared} />
              ))}
              {pages.length > PAGE_ROWS ? (
                <tr role="row" className={ui.more}>
                  <td role="cell" className={ui.stage}><span className={ui.srOnly}>ページ</span></td>
                  <td role="cell" colSpan={6}>
                    <button type="button" aria-expanded={everyPage} onClick={() => setEveryPage(!everyPage)}>{everyPage ? `上位${PAGE_ROWS}ページに戻す` : `ほか${pages.length - PAGE_ROWS}ページ`}</button>
                  </td>
                </tr>
              ) : null}
            </tbody>
          ) : null}
          {byStage.map(({ stage, triggers }) => (
            <tbody key={stage} role="rowgroup">
              {triggers.map(({ id, label }, index) => <NumbersRow key={id} stage={stages[stage]} first={index === 0} label={label} value={values[id]} {...shared} />)}
            </tbody>
          ))}
        </table>

        <Attributes site={site} metrics={metrics} period={period} />

        <details className={ui.daily}>
          <summary>日別データ</summary>
          <div className={ui.dailyScroll} tabIndex={0} role="region" aria-label={`${site.name}の日別データ`}>
            <table>
              <thead><tr><th scope="col">日</th>{columns.map(({ id, label }) => <th key={id} scope="col">{label}</th>)}</tr></thead>
              <tbody>
                {days.map((day, index) => (
                  <tr key={day}>
                    <th scope="row">{fullDay(day)}</th>
                    {columns.map(({ id, daily }) => <td key={id}>{daily.at(index - days.length) ?? "未計測"}</td>)}
                  </tr>
                )).reverse()}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </section>
  );
}

function Choice<Value extends string>({ legend, name, options, value, onChange }: {
  legend: string; name: string; options: readonly (readonly [Value, string])[]; value: Value; onChange: (value: Value) => void;
}) {
  return (
    <fieldset className={ui.choice}>
      <legend className={ui.srOnly}>{legend}</legend>
      <div>
        {options.map(([option, label]) => (
          <label key={option} data-checked={option === value}>
            <input type="radio" name={name} checked={option === value} onChange={() => onChange(option)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const time = new Intl.DateTimeFormat("ja-JP", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });

function SignIn({ clientId, onCredential, onProblem }: { clientId: string; onCredential: (credential: string) => void; onProblem: (problem: AdminError) => void }) {
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => {
    drawSignIn(place.current!, clientId, onCredential).catch(onProblem);
  }, [clientId, onCredential, onProblem]);
  return <div ref={place} className={ui.signIn} />;
}

export function AdminMetricsPage({ clientId, sample, header, footer }: { clientId: string; sample?: AdminMetrics; header: ReactNode; footer: ReactNode }) {
  const [period, setPeriod] = useState<Period>("d30");
  const [country, setCountry] = useState<CountryScope>("jp");
  const [loaded, setLoaded] = useState<Partial<Record<CountryScope, Loaded>>>({});
  const [error, setError] = useState<{ code: AdminErrorCode; detail: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const started = useRef(false);
  /** Counts loads and sign-outs, so that answers to an earlier one are dropped. */
  const turn = useRef(0);

  const forget = useCallback(() => {
    saved.clear();
    setLoaded({});
    setSignedOut(true);
  }, []);

  const load = useCallback(async () => {
    const mine = ++turn.current;
    setLoading(true);
    setError(null);
    try {
      // Japan first: it is what the page opens with. The rest follows without being asked for.
      for (const scope of ["jp", "all"] as const) {
        const answer = { metrics: await collect(runReports, new Date(), scope), at: Date.now() };
        if (turn.current !== mine) return;
        saved.write(scope, answer);
        setLoaded((current) => ({ ...current, [scope]: answer }));
      }
    } catch (problem) {
      if (turn.current !== mine) return;
      const { code, detail } = problem instanceof AdminError ? problem : { code: "ga4" as const, detail: String(problem) };
      // Without a session the sign-in button says it all. The numbers go with the session.
      if (code === "signed_out") forget();
      else setError({ code, detail });
    } finally {
      if (turn.current === mine) setLoading(false);
    }
  }, [forget]);

  const enter = useCallback(async (credential: string) => {
    setLoading(true);
    setError(null);
    try {
      await openSession(credential);
      setSignedOut(false);
    } catch (problem) {
      setLoading(false);
      return setError(problem instanceof AdminError ? problem : { code: "sign_in", detail: String(problem) });
    }
    await load();
  }, [load]);

  const leave = () => {
    turn.current += 1;
    setLoading(false);
    setError(null);
    forget();
    closeSession().catch(({ code, detail }: AdminError) => setError({ code, detail }));
  };

  useEffect(() => {
    if (sample || started.current) return;
    started.current = true;
    const [jp, all] = [saved.read("jp"), saved.read("all")];
    setLoaded({ ...(jp ? { jp } : {}), ...(all ? { all } : {}) });
    void load();
  }, [load, sample]);

  // Before signing in there is nothing to tell, so the page is a door and no more.
  if (!sample && !loaded.jp && !loaded.all) return (
    <main id="main" className={`${ui.page} ${ui.gate}`}>
      <h1>Admin</h1>
      {error ? <div role="alert"><p>{errors[error.code]}</p>{error.detail ? <code>{error.detail}</code> : null}</div> : null}
      {loading ? <p role="status">読み込み中</p> : null}
      {signedOut && !loading ? <SignIn clientId={clientId} onCredential={enter} onProblem={setError} /> : null}
      {error && !signedOut && !loading ? <button type="button" className={ui.cta} onClick={load}>更新</button> : null}
    </main>
  );

  const current = sample ? { metrics: { ...sample, country }, at: 0 } : loaded[country];
  const metrics = current?.metrics;
  const japan = sample ?? loaded.jp?.metrics;
  const warnings = japan ? warningsFor(japan) : [];
  const silent = new Set(warnings.map(({ id }) => id));
  const range = metrics ? rangeOf(period, metrics.today, metrics.firstDay) : undefined;
  // Whether the numbers are still coming is the first thing to tell: everything else waits for it.
  const outcome = loading ? (metrics ? "更新中" : "読み込み中") : error ? errors[error.code] : !metrics ? "データなし" : warnings.length ? "要確認" : "更新完了";
  const state = loading ? "updating" : error || warnings.length ? "attention" : metrics ? "done" : undefined;
  return (
    <>
    {header}
    <main id="main" className={ui.page}>
      <div className={ui.bar}>
        <div className={ui.shell}>
          <Choice legend="期間" name="period" options={periodIds.map((id) => [id, periods[id].label] as const)} value={period} onChange={setPeriod} />
          <dl className={ui.range}>
            <div><dt>集計期間</dt><dd>{range ? span(range.current) : "–"}</dd></div>
            <div><dt>前期</dt><dd>{range?.previous ? span(range.previous) : "–"}</dd></div>
          </dl>
        </div>
      </div>

      <section className={ui.hero} aria-labelledby="admin-title">
        <div className={ui.shell}>
          <div className={ui.intro}>
            <h1 id="admin-title">Analytics</h1>
            <Choice legend="対象" name="country" options={[["jp", "国内"], ["all", "全世界"]] as const} value={country} onChange={setCountry} />
            <div className={ui.notes}>
              {range && range.current.start <= MEASUREMENT_FIXED_ON ? <p>{shortDay(MEASUREMENT_FIXED_ON)}以前は自分と自動アクセスを含む</p> : null}
              {metrics?.thresholded ? <p>GA4が一部の人数を非表示</p> : null}
              {!sample ? <button type="button" onClick={leave}>ログアウト</button> : null}
            </div>
          </div>

          <div className={ui.arrival}>
            <ul className={ui.sources}>
              {sites.map((site) => (
                <li key={site.id} data-site={site.id}>
                  <a href={metrics ? `#${site.id}` : undefined}>
                    <span>{site.name}</span>
                    {metrics ? <b><strong>{metrics.sites[site.id][visitors.id].people[period]}</strong>人</b> : <b aria-hidden="true">–</b>}
                  </a>
                </li>
              ))}
            </ul>
            <Threads key={metrics ? "arrived" : "waiting"} silent={silent} arrived={Boolean(metrics)} />
            <div className={ui.outcome} data-state={state}>
              <div role={error ? "alert" : "status"}><h2>{outcome}</h2>{error?.detail ? <code>{error.detail}</code> : null}</div>
              {!error && warnings.length ? <ul>{warnings.map(({ id, text }) => <li key={id}>{text}</li>)}</ul> : null}
              {current?.at ? <p>{time.format(current.at)}{!loading && !error && warnings.length ? " 更新完了" : "時点の数字"}</p> : null}
              {error && !loading ? <button type="button" className={ui.cta} onClick={load}>更新</button> : null}
            </div>
          </div>
          {sample ? <p className={ui.sample}>見本データ</p> : null}
        </div>
      </section>

      {metrics ? sites.map((site) => <SiteSection key={site.id} site={site} metrics={metrics} period={period} onPeriod={setPeriod} />) : null}
    </main>
    {footer}
    </>
  );
}
