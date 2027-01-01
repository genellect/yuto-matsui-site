import { Fragment, type ReactNode } from "react";
import { attributeLabel } from "./attribute-labels";
import { shortDay, signed, weekday } from "./format";
import { addDays, rankPages, sites, visitors, type AdminMetrics, type Site, type Warning } from "./metrics";
import ui from "./admin.module.css";

// What the page opens with: yesterday and the last seven days, each beside what it is compared with.
// It does not follow the period switch, which belongs to the tables below it.

const WEEK = 7;
const TOP_ROWS = 3;
/** One person must not fill the chart, so its height stands for at least this many. */
const LEAST_HEIGHT = 5;

/** A path may be longer than its column: it breaks after a slash, but not after the first. */
export function Path({ path }: { path: string }) {
  return path.split("/").map((part, index) => <Fragment key={index}>{index ? "/" : null}{index > 1 ? <wbr /> : null}{part}</Fragment>);
}

/** A number of people, what it was before, and the difference. Shares would turn one person into −25%. */
function Headline({ label, people, before, than, silent }: { label: string; people: number; before: number | null; than: string; silent: boolean }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className={ui.headline} data-none={(silent && people === 0) || undefined}><strong>{people}</strong>人</dd>
      <dd className={ui.compared}>{than} {before === null ? "–" : <>{before}人<b>{signed(people - before)}人</b></>}</dd>
    </div>
  );
}

/** Seven days, each beside the same weekday of the week before. */
function Week({ daily, today }: { daily: (number | null)[]; today: string }) {
  const days = Array.from({ length: WEEK }, (_, index) => {
    const ago = WEEK - index;
    return { day: addDays(today, -ago), people: daily.at(-ago) ?? 0, before: daily.at(-ago - WEEK) ?? 0 };
  });
  const highest = Math.max(LEAST_HEIGHT, ...days.flatMap(({ people, before }) => [people, before]));
  const height = (people: number) => ({ height: `${(people / highest) * 100}%` });
  return (
    <>
      <ol className={ui.week} aria-label="日別の閲覧者">
        {days.map(({ day, people, before }) => (
          <li key={day}>
            <span className={ui.srOnly}>{`${shortDay(day)}（${weekday(day)}） ${people}人、前の週 ${before}人`}</span>
            <span className={ui.pair} aria-hidden="true">
              <i data-before style={height(before)}><b>{before}</b></i>
              <i style={height(people)}><b>{people}</b></i>
            </span>
            <span className={ui.day} aria-hidden="true">{shortDay(day)} <span>{weekday(day)}</span></span>
          </li>
        ))}
      </ol>
      <p className={ui.legend} aria-hidden="true"><span><i data-before />前の週</span><span><i />直近7日</span><span><i data-last />昨日</span></p>
    </>
  );
}

function Top({ id, title, rows }: { id: string; title: string; rows: { key: string; label: ReactNode; people: number }[] }) {
  return (
    <div>
      <h3 id={id}>{title}<span>（直近7日）</span></h3>
      {rows.length
        ? <ul aria-labelledby={id}>{rows.map(({ key, label, people }) => <li key={key}><span>{label}</span><b>{people}人</b></li>)}</ul>
        : <p className={ui.muted}>なし</p>}
    </div>
  );
}

function SiteSummary({ site, metrics, warning }: { site: Site; metrics: AdminMetrics; warning?: Warning }) {
  const values = metrics.sites[site.id];
  const { people, previous, daily } = values[visitors.id];
  const pages = rankPages(metrics.pages[site.id], "d7").filter((page) => page.people.d7 > 0).slice(0, TOP_ROWS);
  const sources = metrics.attributes[site.id].source.d7.slice(0, TOP_ROWS);
  return (
    <section data-site={site.id} aria-label={`${site.name}の要約`}>
      <div className={ui.lead}>
        <div className={ui.name}>
          <h2><a href={`#${site.id}`}>{site.name}</a></h2>
          {warning ? <p>{warning.text}</p> : null}
        </div>
        <dl className={ui.headlines}>
          <Headline label="昨日の閲覧者" people={people.d1} before={daily.at(-1 - WEEK) ?? null} than={`先週の${weekday(addDays(metrics.today, -1))}曜`} silent={!!warning} />
          <Headline label="直近7日の閲覧者" people={people.d7} before={previous.d7} than="前の7日" silent={!!warning} />
        </dl>
      </div>
      <div className={ui.rest}>
        {/* On a phone the two sites' numbers come first, which parts these from the name above. */}
        <p className={ui.again} aria-hidden="true">{site.name}</p>
        <Week daily={daily} today={metrics.today} />
        <table className={ui.results}>
          <thead><tr><th scope="col">成果</th><th scope="col">昨日</th><th scope="col">直近7日</th><th scope="col">30日</th></tr></thead>
          <tbody>
            {site.triggers.filter(({ stage }) => stage === "action").map(({ id, label }) => (
              <tr key={id}>
                <th scope="row">{label}</th>
                {(["d1", "d7", "d30"] as const).map((period) => {
                  const number = values[id].people[period];
                  return <td key={period} data-none={number === 0 || undefined}><b>{number}</b>人</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className={ui.tops}>
          <Top id={`${site.id}-top-pages`} title="ページ" rows={pages.map(({ path, people }) => ({ key: path, label: <Path path={path} />, people: people.d7 }))} />
          <Top id={`${site.id}-top-sources`} title="流入元" rows={sources.map(({ value, people }) => ({ key: value, label: attributeLabel("source", value), people }))} />
        </div>
      </div>
    </section>
  );
}

export function Summary({ metrics, warnings }: { metrics: AdminMetrics; warnings: Warning[] }) {
  return (
    <div className={ui.summary}>
      {sites.map((site) => <SiteSummary key={site.id} site={site} metrics={metrics} warning={warnings.find(({ id }) => id === site.id)} />)}
    </div>
  );
}
