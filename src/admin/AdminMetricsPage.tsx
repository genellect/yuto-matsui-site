"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ADMIN_METRICS_ENDPOINT,
  MEASUREMENT_FIXED_ON,
  addDays,
  attributes,
  sites,
  stages,
  visitors,
  warningsFor,
  type AdminMetrics,
  type AdminMetricsError,
  type Attribute,
  type CountryScope,
  type PeriodDays,
  type Site,
  type Stage,
  type Trigger,
  type TriggerMetrics
} from "./metrics";
import { attributeLabel } from "./attribute-labels";
import ui from "./admin.module.css";

// Copy on this page is labels and values, read by one person who knows what they mean.
// Explanations belong in docs/admin/metrics.md, which lists these errors with their fixes.
const errors: Record<AdminMetricsError | "offline", string> = {
  signed_out: "ログインの期限切れ",
  access_configuration: "Cloudflare Access 未設定",
  ga4_configuration: "GA4の鍵が未登録、または無効",
  ga4_permission: "GA4の閲覧権限なし",
  ga4_disabled: "Google Analytics Data API が無効",
  ga4_busy: "GA4の利用上限",
  ga4: "GA4の取得エラー",
  offline: "接続エラー"
};

const shortDay = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
const fullDay = (day: string) => `${day.slice(0, 4)}/${shortDay(day)}`;
/** The year is written on both ends only where it changes. */
const span = (start: string, end: string) => `${fullDay(start)}〜${start.slice(0, 4) === end.slice(0, 4) ? shortDay(end) : fullDay(end)}`;
const weekLabel = (monday: string) => `${shortDay(monday)}〜${shortDay(addDays(monday, 6))}`;
const signed = (value: number) => (value > 0 ? `+${value}` : value < 0 ? `−${-value}` : "±0");

/** One or two people must not fill the chart, so its height stands for at least this many. */
const LEAST_CHART_HEIGHT = 5;

/** People per week as bars on one baseline. The table under each site carries the same values. */
function Weeks({ metrics, weekStarts }: { metrics: TriggerMetrics; weekStarts: string[] }) {
  const [shown, setShown] = useState<number | null>(null);
  if (metrics.weeks.every((value) => value === null)) return <span className={ui.muted}>{shortDay(MEASUREMENT_FIXED_ON)}〜</span>;
  const highest = Math.max(LEAST_CHART_HEIGHT, ...metrics.weeks.map((value) => value ?? 0));
  return (
    <div className={ui.weeks} aria-hidden="true" onPointerLeave={() => setShown(null)}>
      {metrics.weeks.map((value, index) => (
        <span
          key={weekStarts[index]}
          className={ui.week}
          data-unmeasured={value === null || undefined}
          data-fixed={(index > 0 && weekStarts[index - 1] <= MEASUREMENT_FIXED_ON && weekStarts[index] > MEASUREMENT_FIXED_ON) || undefined}
          data-shown={shown === index || undefined}
          onPointerEnter={() => setShown(index)}
        >
          {value ? <i style={{ height: `${(value / highest) * 100}%` }} /> : null}
        </span>
      ))}
      {shown === null ? null : (
        <span className={ui.tip} style={{ left: `${((shown + 0.5) / metrics.weeks.length) * 100}%` }}>
          <strong>{metrics.weeks[shown] === null ? "未計測" : `${metrics.weeks[shown]}人`}</strong>
          {weekLabel(weekStarts[shown])}
        </span>
      )}
    </div>
  );
}

function Change({ metrics }: { metrics: TriggerMetrics }) {
  return metrics.previousPeople === null ? <span className={ui.muted}>–</span> : <>{signed(metrics.people - metrics.previousPeople)}</>;
}

function LastRecord({ metrics }: { metrics: TriggerMetrics }) {
  if (metrics.lastRecorded) return <>{shortDay(metrics.lastRecorded)}</>;
  return <span className={ui.muted}>なし</span>;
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

function Attributes({ site, metrics }: { site: Site; metrics: AdminMetrics }) {
  const total = metrics.sites[site.id][visitors.id].people;
  return (
    <div className={ui.attributes}>
      {(Object.keys(attributes) as Attribute[]).map((attribute) => {
        const rows = metrics.attributes[site.id][attribute];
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

function SiteSection({ site, metrics }: { site: Site; metrics: AdminMetrics }) {
  const values = metrics.sites[site.id];
  const total = values[visitors.id];
  const byStage = (Object.keys(stages) as Stage[])
    .map((stage) => ({ stage, triggers: site.triggers.filter((trigger) => trigger.stage === stage) }))
    .filter(({ triggers }) => triggers.length > 0);
  const heading = `${site.id}-title`;
  return (
    <section className={ui.site} id={site.id} data-site={site.id} aria-labelledby={heading}>
      <div className={ui.shell}>
      <header className={ui.siteHead}>
        <h2 id={heading}>{site.name}</h2>
        <a className={ui.outlet} href={site.origin} target="_blank" rel="noopener noreferrer" aria-label={`${site.name}を開く`}><Outlet /></a>
        <dl className={ui.visitors}>
          <div><dt>閲覧者</dt><dd><strong>{total.people}</strong>人</dd></div>
          <div><dt>前期比</dt><dd><Change metrics={total} /></dd></div>
          <div><dt>最終記録</dt><dd><LastRecord metrics={total} /></dd></div>
        </dl>
        <div className={ui.overall}>
          <Weeks metrics={total} weekStarts={metrics.weekStarts} />
          <p aria-hidden="true"><span>{shortDay(metrics.weekStarts[0])}</span><span>{shortDay(addDays(metrics.weekStarts.at(-1)!, 6))}</span></p>
        </div>
      </header>

      {/* Roles are explicit because the phone layout replaces the table display values. */}
      <table className={ui.triggers} role="table" aria-labelledby={heading}>
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col"><span className={ui.srOnly}>段階</span></th>
            <th role="columnheader" scope="col"><span className={ui.srOnly}>項目</span></th>
            <th role="columnheader" scope="col">人数</th>
            <th role="columnheader" scope="col">閲覧者比</th>
            <th role="columnheader" scope="col">前期比</th>
            <th role="columnheader" scope="col">週別 {shortDay(metrics.weekStarts[0])}〜{shortDay(addDays(metrics.weekStarts.at(-1)!, 6))}</th>
            <th role="columnheader" scope="col">最終記録</th>
          </tr>
        </thead>
        {byStage.map(({ stage, triggers }) => (
          <tbody key={stage} role="rowgroup">
            {triggers.map((trigger, index) => {
              const value = values[trigger.id];
              return (
                <tr key={trigger.id} role="row">
                  <td role="cell" className={ui.stage}><span className={index > 0 ? ui.srOnly : undefined}>{stages[stage]}</span></td>
                  <th role="rowheader" scope="row">{trigger.label}</th>
                  <td role="cell" className={ui.people}><strong>{value.people}</strong>人</td>
                  <td role="cell" data-label="閲覧者比" className={ui.fact}>{total.people ? `${Math.round((value.people / total.people) * 100)}%` : "–"}</td>
                  <td role="cell" data-label="前期比" className={ui.fact}><Change metrics={value} /></td>
                  <td role="cell" className={ui.trend}><Weeks metrics={value} weekStarts={metrics.weekStarts} /></td>
                  <td role="cell" data-label="最終" className={ui.fact}><LastRecord metrics={value} /></td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>

      <Attributes site={site} metrics={metrics} />

      <details className={ui.weekly}>
        <summary>週別データ</summary>
        <div className={ui.weeklyScroll} tabIndex={0} role="region" aria-label={`${site.name}の週別データ`}>
          <table>
            <thead><tr><th scope="col">週</th>{[visitors, ...site.triggers].map(({ id, label }) => <th key={id} scope="col">{label}</th>)}</tr></thead>
            <tbody>
              {metrics.weekStarts.map((monday, index) => (
                <tr key={monday}>
                  <th scope="row">{weekLabel(monday)}</th>
                  {[visitors, ...site.triggers].map(({ id }) => <td key={id}>{values[id].weeks[index] ?? "未計測"}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      </div>
    </section>
  );
}

function Choice<Value extends string | number>({ legend, name, options, value, onChange }: {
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

export function AdminMetricsPage({ sample }: { sample?: AdminMetrics }) {
  const [days, setDays] = useState<PeriodDays>(28);
  const [country, setCountry] = useState<CountryScope>("jp");
  const [metrics, setMetrics] = useState<AdminMetrics | undefined>(sample);
  const [error, setError] = useState<keyof typeof errors | null>(null);
  const [loading, setLoading] = useState(!sample);
  const loaded = useRef(new Map<string, AdminMetrics>());

  const load = useCallback(async (signal: AbortSignal) => {
    const key = `days=${days}&country=${country}`;
    const known = loaded.current.get(key);
    setError(null);
    if (known) { setMetrics(known); setLoading(false); return; }
    setLoading(true);
    try {
      // An expired Access session answers with a redirect to its sign-in page.
      const response = await fetch(`${ADMIN_METRICS_ENDPOINT}?${key}`, { redirect: "manual", signal });
      if (response.type === "opaqueredirect") { setError("signed_out"); return; }
      const body = await response.json().catch(() => ({})) as AdminMetrics & { code?: AdminMetricsError };
      if (!response.ok || !body.sites) { setError(body.code && body.code in errors ? body.code : "ga4"); return; }
      loaded.current.set(key, body);
      setMetrics(body);
    } catch {
      if (!signal.aborted) setError("offline");
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [days, country]);

  useEffect(() => {
    if (sample) return;
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, sample]);

  const shown = error ? undefined : metrics;
  const warnings = shown ? warningsFor(shown) : [];
  const silent = new Set(warnings.map(({ id }) => id));
  const mixed = shown && shown.previous.start <= MEASUREMENT_FIXED_ON;
  const outcome = error ? errors[error] : !shown ? "読み込み中" : warnings.length ? "要確認" : "計測中";
  return (
    <main id="main" className={ui.page}>
      <section className={ui.hero} aria-labelledby="admin-title">
        <div className={ui.shell}>
          <div className={ui.intro}>
            <h1 id="admin-title">Analytics</h1>
            <dl className={ui.period}>
              <div><dt>集計期間</dt><dd>{shown ? span(shown.current.start, shown.current.end) : "–"}</dd></div>
              <div><dt>前期</dt><dd>{shown ? span(shown.previous.start, shown.previous.end) : "–"}</dd></div>
            </dl>
            {mixed ? <p className={ui.note}>{shortDay(MEASUREMENT_FIXED_ON)}以前は自分と自動アクセスを含む</p> : null}
            {shown?.thresholded ? <p className={ui.note}>GA4が一部の人数を非表示</p> : null}
            <div className={ui.controls}>
              <Choice legend="期間" name="days" options={[[28, "直近28日"], [90, "直近90日"]] as const} value={days} onChange={setDays} />
              <Choice legend="対象" name="country" options={[["jp", "国内"], ["all", "全世界"]] as const} value={country} onChange={setCountry} />
            </div>
          </div>

          <div className={ui.arrival} aria-busy={loading}>
            <ul className={ui.sources}>
              {sites.map((site) => {
                const total = shown?.sites[site.id][visitors.id];
                return (
                  <li key={site.id} data-site={site.id}>
                    <a href={shown ? `#${site.id}` : undefined}>
                      <span>{site.name}</span>
                      {total ? <b><strong>{total.people}</strong>人</b> : <b aria-hidden="true">–</b>}
                    </a>
                  </li>
                );
              })}
            </ul>
            <Threads key={shown ? "arrived" : "waiting"} silent={silent} arrived={Boolean(shown)} />
            <div className={ui.outcome} data-tone={error || warnings.length ? "attention" : undefined}>
              <div role={error ? "alert" : "status"}><h2>{loading && shown ? "読み込み中" : outcome}</h2></div>
              {error ? <button type="button" onClick={() => window.location.reload()}>{error === "signed_out" ? "再ログイン" : "再読み込み"}</button> : null}
              {warnings.length ? <ul>{warnings.map(({ id, text }) => <li key={id}>{text}</li>)}</ul> : null}
              {shown?.inquiries === null ? <p>問い合わせ　受付件数の取得エラー</p> : null}
            </div>
          </div>
          {sample ? <p className={ui.sample}>見本データ</p> : null}
        </div>
      </section>

      {shown ? (
        <div className={ui.results} aria-busy={loading}>
          {sites.map((site) => <SiteSection key={site.id} site={site} metrics={shown} />)}
        </div>
      ) : null}

      <section className={ui.optOut} aria-labelledby="opt-out-title">
        <div className={ui.shell}>
          <h2 id="opt-out-title">計測除外</h2>
          <div>
            <p>ブラウザごとに設定</p>
            <ul>
              {sites.map(({ id, name, origin }) => (
                <li key={id}>
                  <a className={ui.cta} href={`${origin}/?measure=off`} target="_blank" rel="noopener noreferrer"><span>{name} を除外</span><Outlet /></a>
                  <a className={ui.back} href={`${origin}/?measure=on`} target="_blank" rel="noopener noreferrer" aria-label={`${name} の除外を解除`}>解除</a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </main>
  );
}
