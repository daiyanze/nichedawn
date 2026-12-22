/** /admin/visitors: how many came, to which pages, from where and with what. A press on a row narrows everything to it. ?range= and one parameter for each filter are the state of the page. */
import type { AdminVisits, MonitorRange, VisitBy, VisitFilter, VisitList } from "../../../src/me";
import { action, Html, onCleanup, setQuery, signal, type PageCtx } from "../../../lean";
import { Cols } from "../../components/cols";
import { ic } from "../../components/icons";
import { RangePick, rangeFrom } from "../../components/range";
import { lang } from "../../shell/i18n";
import { data, load, show, title } from "../../lib/site";
import { clock } from "../../lib/when";

const DASHBOARD = "https://dash.cloudflare.com/?to=/:account/web-analytics", FIRST = 8;
const LABEL: Record<VisitBy, string> = { source: "Source", page: "Page", country: "Country", device: "Device", browser: "Browser", system: "System" };
const BY = Object.keys(LABEL) as VisitBy[];
/** The lists, by the box they share: a box with more than one has tabs. */
const PANES: [list: VisitList, name: string, by: VisitBy][][] = [
  [["sources", "Sources", "source"]], [["pages", "Top pages", "page"], ["entries", "Entry pages", "page"]],
  [["countries", "Countries", "country"]], [["devices", "Devices", "device"], ["browsers", "Browsers", "browser"], ["systems", "Systems", "system"]],
];
const BEFORE: Record<MonitorRange, string> = { "24h": "Compared with the 24 hours before", "7d": "Compared with the 7 days before", "30d": "Compared with the 30 days before" };
const n = (v: number) => Math.round(v).toLocaleString("en-US");
const names = new Intl.DisplayNames([lang === "zh" ? "zh-CN" : "en"], { type: "region" });
const country = (code: string) => { try { return names.of(code) ?? code; } catch { return code; } };
/** The words for one name in a list; what stands for itself (an address, a browser) is not translated. */
const Name = ({ by, name }: { by: VisitBy; name: string }) => {
  if (!name) return <span>Not known</span>;
  if (by === "source" && name === "direct") return <span>Direct or unknown</span>;
  if (by === "device") return <span>{name[0].toUpperCase() + name.slice(1)}</span>;
  if (by === "country" && name === "T1") return <span>Tor network</span>;
  const s = by === "country" ? country(name) : name;
  return <span translate="no" title={s}>{s}</span>;
};
/** "Up 12%" against the period before; nothing when there is nothing to compare with. */
const change = (now: number, was: number) => {
  const p = was > 0 ? Math.round((now / was - 1) * 100) : 0;
  return p ? `${p > 0 ? "Up" : "Down"} ${n(Math.abs(p))}%` : null;
};

type Pick = (by: VisitBy, name: string | null) => void;
const Pane = ({ lists, v, by, pick }: { lists: (typeof PANES)[number]; v: () => AdminVisits; by: () => VisitFilter; pick: Pick }) => {
  const tab = signal(lists[0]), all = signal(false);
  const rows = () => {
    const [list, , kind] = tab.value, got = v()[list], max = got[0]?.n ?? 1, total = list === "pages" ? v().views : v().visits;
    if (!got.length) return <p class="meta">Nothing in this period</p>;
    return (
      <>
        <ul class="adranks">{(all.value ? got : got.slice(0, FIRST)).map((r) => (
          <li><button type="button" disabled={!r.name} aria-pressed={by()[kind] === r.name} onClick={() => pick(kind, by()[kind] === r.name ? null : r.name)}>
            <i style={`width:${((r.n / max) * 100).toFixed(1)}%`}></i><Name by={kind} name={r.name} /><b>{n(r.n)}</b><small>{`${Math.min(100, Math.round((r.n / Math.max(1, total)) * 100))}%`}</small>
          </button></li>
        ))}</ul>
        {got.length > FIRST && <button type="button" class="linkbtn" onClick={() => { all.value = !all.value; }}>{all.value ? "Show the first 8" : `Show all ${got.length}`}</button>}
      </>
    );
  };
  return (
    <section>
      <div class="adtop">
        {lists.length === 1 ? <h2>{lists[0][1]}</h2> : <span class="adseg" role="group" aria-label={LABEL[lists[0][2]]}>{lists.map((l) => <button type="button" aria-pressed={() => tab.value === l} onClick={() => { tab.value = l; all.value = false; }}>{l[1]}</button>)}</span>}
        <span class="meta">{() => (tab.value[0] === "pages" ? "Views" : "Visits")}</span>
      </div>
      <>{rows}</>
    </section>
  );
};

export default async function visitorsPage(ctx: PageCtx) {
  title("Visitors");
  const range = signal<MonitorRange>(rangeFrom(ctx.query.get("range"))), chart = signal<"visits" | "views">("visits");
  const by = signal<VisitFilter>(Object.fromEntries(BY.flatMap((k) => { const s = ctx.query.get(k); return s ? [[k, s]] : []; })));
  const query = () => new URLSearchParams({ range: range.peek(), ...by.peek() }).toString();
  const v = signal(await load<AdminVisits>(`/api/admin/visits?${query()}`));
  // the numbers are of this minute: an answer kept from before is not used again
  const read = action(async (o?: { signal: null }) => {
    const asked = query(), url = `/api/admin/visits?${asked}`;
    data.clear(url);
    const got = await load<AdminVisits>(url, o);
    if (query() === asked) v.value = got;
  });
  const moved = () => { setQuery({ range: range.peek() === "24h" ? "" : range.peek(), ...by.peek() }); void read.run(); };
  const pick: Pick = (k, name) => { const { [k]: _, ...rest } = by.peek(); by.value = name ? { ...rest, [k]: name } : rest; moved(); };
  const tick = setInterval(() => { if (!document.hidden && v.peek().state === "ok") void read.run({ signal: null }); }, 60_000);
  onCleanup(() => clearInterval(tick));

  const Stats = () => {
    const x = v.value, per = (a: { visits: number; views: number }) => (a.visits ? a.views / a.visits : 0);
    const one = (id: "visits" | "views", name: string) => (
      <button type="button" aria-pressed={() => chart.value === id} onClick={() => { chart.value = id; }}><span>{name}</span><b>{n(x[id])}</b><span>{change(x[id], x.was[id])}</span></button>
    );
    return <div class="adstats">{one("visits", "Visits")}{one("views", "Views")}<div><span>Views per visit</span><b>{per(x).toFixed(1)}</b><span>{change(per(x), per(x.was))}</span></div><p class="meta">{x.was.visits > 0 && BEFORE[x.range]}</p></div>;
  };
  const Chart = () => {
    const x = v.value, points = chart.value === "visits" ? x.points : x.seen;
    return <figure class="admain" role="img" aria-label={`${chart.value === "visits" ? "Visits" : "Views"}: ${points.join(", ")}`}><Cols main points={points} from={x.from} step={x.step} now={x.now} /><figcaption><span>{clock(x.from, x.now)}</span><span>Now</span></figcaption></figure>;
  };
  show(
    <div class="phead"><div class="adhead"><h1>Visitors</h1>{() => v.value.state === "ok" && <span class={{ chipst: true, adnow: true, on: v.value.online > 0 }}><i></i>{`${v.value.online ? `About ${n(v.value.online)}` : "Nobody"} in the last 5 minutes`}</span>}</div>
      <RangePick range={range} pick={(id) => { range.value = id; moved(); }} /></div>,
    <>{() => read.error.value && <p class="ferr" role="alert">{read.error.value}</p>}</>,
    <>{() => Object.keys(by.value).length > 0 && <div class="adkeys" role="group" aria-label="Filters">
      {BY.map((k) => by.value[k] && <button type="button" title="Remove" onClick={() => pick(k, null)}><span>{LABEL[k]}</span><Name by={k} name={by.value[k]} /><Html html={ic("close")} /></button>)}
      {Object.keys(by.value).length > 1 && <button type="button" class="linkbtn" onClick={() => { by.value = {}; moved(); }}>Clear filters</button>}
    </div>}</>,
    <>{() => (v.value.state === "off" ? <p class="meta">The key to read them, ANALYTICS_TOKEN, is not set</p> : v.value.state === "failed" ? <p class="meta">Cloudflare did not answer or refused the key</p> : null)}</>,
    <div hidden={() => v.value.state !== "ok"}>
      {Stats}
      {Chart}
      <div class="adpanes">{PANES.map((lists) => <Pane lists={lists} v={() => v.value} by={() => by.value} pick={pick} />)}</div>
      <p class="meta adrule">A visit begins when somebody comes from another site or opens the address directly</p>
      {() => by.value.source && <p class="meta">Only the first page of a visit says where it came from, so with a source chosen the views are those first pages</p>}
      {() => v.value.range !== "24h" && <p class="meta">Numbers older than a few days are estimated from a sample</p>}
      <p class="adtop"><a href={DASHBOARD} target="_blank" rel="nofollow noopener">See more in Cloudflare</a></p>
    </div>,
  );
}
