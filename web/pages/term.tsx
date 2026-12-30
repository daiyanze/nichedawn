/** /term?t=: the one-page brief of a term, with its “copy prototype prompt” button and its trend. */
import { On } from "../components/on";
import type { Payoff } from "../../src/record";
import { FollowButton } from "../components/follow";
import type { DayMeta, TermIndex } from "../../src/types";
import type { TermHistory } from "../lib/model";
import { MEASURES, statusChanges, statusCls, termChart, trendDays, type Measure } from "../components/termchart";
import { effect, setParam, signal } from "../../lean";
import { Help } from "../components/ui";
import { app, bindTips, fmt, load, q, show, summaryOf, title } from "../lib/site";
import { BriefView, loadBrief } from "../components/brief";
import { PAYOFF } from "../lib/files";
import { NotLoaded, underSummary } from "../components/summary";
import { loadStores, OtherStores } from "../components/stores";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => [PAYOFF];

/** The trend block: a measure picker, the chart with its status band, and the days the status changed. */
function Trend({ term, idx, hist, scanDays }: { term: string; idx: TermIndex; hist: TermHistory; scanDays: string[] }) {
  const asked = new URLSearchParams(location.search).get("m");
  const m = signal<Measure>(MEASURES.some(([k]) => k === asked) ? (asked as Measure) : "u");
  const changes = statusChanges(trendDays(term, idx, hist, scanDays, "u"));
  const pick = (k: Measure) => {
    m.value = k;
    setParam("m", k === "u" ? null : k);
  };
  const plot = <div class="tplot"></div> as HTMLElement;
  // the chart is an SVG string: drawn again, with its tips, whenever the measure changes
  effect(() => {
    plot.innerHTML = termChart(trendDays(term, idx, hist, scanDays, m.value), fmt, Math.max(320, Math.min(1160, app.clientWidth - 32)), m.value === "e" ? 100 : undefined);
    bindTips(plot);
  });
  return (
    <div id="ttrend">
      <div class="fbar">
        <div class="seg tabrow" role="group" aria-label="Measure">
          {MEASURES.map(([k, n]) => <button type="button" aria-pressed={() => String(m.value === k)} onClick={() => pick(k)}>{n}</button>)}
        </div>
      </div>
      <div class="card">
        {plot}
        {changes.length > 0 && (
          <p class="tsteps">
            <span class="lab">Status</span>
            {changes.map((x, i) => (
              <>
                {i ? <span class="meta arrow">→</span> : null}
                <span class="meta">{i ? x.day.slice(5) : x.day}</span>{" "}
                <span class={`chipst ${statusCls(x.status)}`}><i></i>{x.status}</span>
              </>
            ))}
          </p>
        )}
      </div>
    </div>
  );
}

/** /term?t=: the brief from the latest scan that checked the term; when no scan did, from the instant check. */
export default async function termPage() {
  const term = (new URLSearchParams(location.search).get("t") ?? "").trim().toLowerCase();
  if (!term) title("Term");
  if (!term) return show(<h1>Term</h1>, <p class="meta">No term given.<On f="check"> <a href="/check">Check a term</a>.</On></p>);
  // opened by its address: the Worker's summary is on screen and stays until everything is in
  const first = summaryOf(term);
  // the Worker's title says more to a search engine than the term alone
  if (!first) title(term);
  if (!first) show(<h1>{term}</h1>, <p class="loading">Reading the store…</p>);
  const [got, stores, payoff, days] = await Promise.all([
    first ? loadBrief(term).catch((e) => ({ error: String(e) })) : loadBrief(term), loadStores(term), load<Payoff | null>("/data/index/payoff.json").catch(() => null),
    load<Record<string, DayMeta>>("/data/index/days.json").catch(() => ({} as Record<string, DayMeta>)),
  ]);
  if ("error" in got && first) return underSummary(first, <NotLoaded href={`/term?t=${q(term)}`} />);
  if ("error" in got) return show(<h1>{term}</h1>, <p class="err">{got.error}</p>);
  const b = got.brief, r = got.live;
  const from = got.day
    ? <>From the scan of <a href={`/day/${got.day}`}>{got.day}</a></>
    : `The daily scan has not written a brief for this term; this one was read from the store now${r?.partial ? ` and counts ${fmt(r.counted)} of ${fmt(r.matched)} matching extensions` : ""}.`;
  const idx: TermIndex = got.readings && Object.keys(got.readings).length ? { [term]: got.readings } : {};
  const hist: TermHistory = got.history && Object.keys(got.history).length ? { [term]: got.history } : {};
  const trend = (idx[term] || hist[term]) && (
    <>
      <h2>Trend<Help>Each day the scan checked this term. The band under the chart is the status of that day; hover it for the early score.</Help></h2>
      <Trend term={term} idx={idx} hist={hist} scanDays={Object.keys(days).sort()} />
    </>
  );
  show(<div class="phead"><div><h1>{term}</h1></div><div class="right"><On f="following"><FollowButton kind="t" id={term} /></On></div></div>, <p class="sub">{from}</p>, <BriefView b={b} payoff={payoff} fate={got.fate} store={got.store} few={got.few} afterLead={<>{trend}<OtherStores stores={stores} /></>} />);
}
