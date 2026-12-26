"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ADMIN_METRICS_ENDPOINT,
  MEASUREMENT_FIXED_ON,
  addDays,
  sites,
  stages,
  visitors,
  warningsFor,
  type AdminMetrics,
  type AdminMetricsError,
  type CountryScope,
  type PeriodDays,
  type Site,
  type Stage,
  type Trigger,
  type TriggerMetrics
} from "./metrics";
import ui from "./admin.module.css";

const errors: Record<AdminMetricsError | "offline", string> = {
  signed_out: "ログインの期限が切れています。ページを読み込み直してログインしてください。",
  access_configuration: "Cloudflare Accessの設定が登録されていません。docs/admin/metrics.md の手順2と3を確認してください。",
  ga4_configuration: "GA4の鍵が登録されていないか、無効です。docs/admin/metrics.md の手順1と3を確認してください。",
  ga4_permission: "GA4の閲覧権限がありません。サービスアカウントをGA4の「閲覧者」に追加してください。",
  ga4_disabled: "Google Analytics Data APIが有効になっていません。Google Cloudで有効にしてください。",
  ga4_busy: "GA4への問い合わせが混み合っています。1分ほど待って、読み込み直してください。",
  ga4: "GA4から数字を取得できませんでした。時間をおいて、読み込み直してください。",
  offline: "サーバーに接続できませんでした。通信を確かめて、読み込み直してください。"
};

const shortDay = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
const weekLabel = (monday: string) => `${shortDay(monday)}〜${shortDay(addDays(monday, 6))}`;
const signed = (value: number) => (value > 0 ? `+${value}` : value < 0 ? `−${-value}` : "±0");

/** One or two people must not fill the chart, so its height stands for at least this many. */
const LEAST_CHART_HEIGHT = 5;

/** People per week as bars on one baseline. The table under each site carries the same values. */
function Weeks({ metrics, weekStarts }: { metrics: TriggerMetrics; weekStarts: string[] }) {
  const [shown, setShown] = useState<number | null>(null);
  if (metrics.weeks.every((value) => value === null)) return <span className={ui.muted}>{shortDay(MEASUREMENT_FIXED_ON)}から計測</span>;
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
  return metrics.previousPeople === null ? <span className={ui.muted}>比較なし</span> : <>{signed(metrics.people - metrics.previousPeople)}</>;
}

function LastRecord({ metrics, trigger }: { metrics: TriggerMetrics; trigger: Trigger }) {
  if (metrics.lastRecorded) return <>{shortDay(metrics.lastRecorded)}</>;
  return <span className={ui.muted}>{trigger.since ? "まだなし" : "90日間なし"}</span>;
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
          <div><dt>前の期間との差</dt><dd><Change metrics={total} /></dd></div>
          <div><dt>最後の記録</dt><dd><LastRecord metrics={total} trigger={visitors} /></dd></div>
        </dl>
        <Weeks metrics={total} weekStarts={metrics.weekStarts} />
      </header>

      {/* Roles are explicit because the phone layout replaces the table display values. */}
      <table className={ui.triggers} role="table" aria-labelledby={heading}>
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col">段階</th>
            <th role="columnheader" scope="col">操作</th>
            <th role="columnheader" scope="col">人数</th>
            <th role="columnheader" scope="col">閲覧者に占める割合</th>
            <th role="columnheader" scope="col">前の期間との差</th>
            <th role="columnheader" scope="col">12週の推移</th>
            <th role="columnheader" scope="col">最後の記録</th>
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
                  <td role="cell" data-label="閲覧者の" className={ui.fact}>{total.people ? `${Math.round((value.people / total.people) * 100)}%` : "–"}</td>
                  <td role="cell" data-label="差" className={ui.fact}><Change metrics={value} /></td>
                  <td role="cell" className={ui.trend}><Weeks metrics={value} weekStarts={metrics.weekStarts} /></td>
                  <td role="cell" data-label="最後" className={ui.fact}><LastRecord metrics={value} trigger={trigger} /></td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>

      <details className={ui.weekly}>
        <summary>週ごとの人数を表で見る</summary>
        <div className={ui.weeklyScroll} tabIndex={0} role="region" aria-label={`${site.name}の週ごとの人数`}>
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
      <legend>{legend}</legend>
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
  const outcome = error ? "数字を表示できません" : !shown ? "GA4から読み込んでいます…" : warnings.length ? "記録を確認してください" : <>3サイトとも<wbr />記録は届いています</>;
  return (
    <main id="main" className={ui.page}>
      <section className={ui.hero} aria-labelledby="admin-title">
        <div className={ui.shell}>
          <div className={ui.intro}>
            <p className={ui.kicker}>アクセス計測</p>
            <h1 id="admin-title">Analytics</h1>
            <p className={ui.period}>
              {shown ? <>{shortDay(shown.current.start)}〜{shortDay(shown.current.end)}の人数。<wbr />差は{shortDay(shown.previous.start)}〜{shortDay(shown.previous.end)}との比較です。</> : null}
            </p>
            <div className={ui.controls}>
              <Choice legend="期間" name="days" options={[[28, "28日"], [90, "90日"]] as const} value={days} onChange={setDays} />
              <Choice legend="対象" name="country" options={[["jp", "国内"], ["all", "すべての国"]] as const} value={country} onChange={setCountry} />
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
              <div role="status"><h2>{loading && shown ? "GA4から読み込んでいます…" : outcome}</h2></div>
              {error ? (
                <div role="alert">
                  <p>{errors[error]}</p>
                  <button type="button" onClick={() => window.location.reload()}>読み込み直す</button>
                </div>
              ) : null}
              {warnings.length ? <ul>{warnings.map(({ id, text }) => <li key={id}>{text}</li>)}</ul> : null}
              {shown ? shown.inquiries === null ? <p>問い合わせの受付件数は取得できませんでした。</p>
                : shown.inquiries.range && !silent.has("inquiries") ? <p>問い合わせは<wbr />受付{shown.inquiries.accepted}件、<wbr />GA4の記録{shown.inquiries.recorded}件<wbr /><span>（{shortDay(shown.inquiries.range.start)}〜{shortDay(shown.inquiries.range.end)}）</span></p>
                  : null : null}
            </div>
          </div>
          {sample ? <p className={ui.sample}>これは見本の数字です。実際のアクセスではありません。</p> : null}
        </div>
      </section>

      {shown ? (
        <div className={ui.results} aria-busy={loading}>
          {sites.map((site) => <SiteSection key={site.id} site={site} metrics={shown} />)}
          <section className={ui.reading} aria-labelledby="reading-title">
            <div className={ui.shell}>
              <h2 id="reading-title">数字の見方</h2>
              <ul>
                {mixed ? <li>{shortDay(MEASUREMENT_FIXED_ON)}以前の数字には、オーナー自身と自動操作のアクセスが含まれます。</li> : null}
                {shown.thresholded ? <li>人数が少ないため、GA4が一部の数字を伏せています。実際より少なく見えることがあります。</li> : null}
                <li>人数はGA4の推定です。同じ人が複数の操作をすると、それぞれに数えます。</li>
                <li>推移は終わった週だけを、項目ごとの高さで示します。5人未満の項目は、いっぱいの高さが5人です。縦の線は計測を直した時点です。</li>
                <li>「最後の記録」は国内のアクセスで見ています。</li>
              </ul>
            </div>
          </section>
        </div>
      ) : null}

      <section className={ui.optOut} aria-labelledby="opt-out-title">
        <div className={ui.shell}>
          <h2 id="opt-out-title">自分のアクセスを<wbr />数えない</h2>
          <div>
            <p>使っているブラウザーごとに、3つとも一度ずつ開いてください。Safariではしばらくすると設定が消えることがあるので、そのときは開き直します。</p>
            <ul>
              {sites.map(({ id, name, origin }) => (
                <li key={id}>
                  <a className={ui.cta} href={`${origin}/?measure=off`} target="_blank" rel="noopener noreferrer"><span>{name}の計測から外す</span><Outlet /></a>
                  <a className={ui.back} href={`${origin}/?measure=on`} target="_blank" rel="noopener noreferrer" aria-label={`${name}の計測に戻す`}>計測に戻す</a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </main>
  );
}
