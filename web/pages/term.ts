/** /term?t=: the one-page brief of a term, with its “copy prototype prompt” button and its trend. */
import type { Payoff } from "../../src/record";
import type { DayMeta, TermIndex } from "../../src/types";
import type { TermHistory } from "../lib/model";
import { MEASURES, statusChanges, statusCls, termChart, trendDays, type Measure } from "../components/termchart";
import { help } from "../components/ui";
import { app, bindTips, esc, fmt, load, title } from "../lib/site";
import { bindBrief, briefHtml, loadBrief } from "../components/brief";
import { PAYOFF, TERMS } from "../lib/files";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => [TERMS, PAYOFF];

/** The trend block: a measure picker, the chart with its status band, and the days the status changed. */
function trendBlock(term: string, idx: TermIndex, hist: TermHistory, scanDays: string[]) {
  const box = app.querySelector<HTMLElement>("#ttrend");
  if (!box) return;
  const params = new URLSearchParams(location.search);
  let m: Measure = MEASURES.some(([k]) => k === params.get("m")) ? (params.get("m") as Measure) : "u";
  const changes = statusChanges(trendDays(term, idx, hist, scanDays, "u"));
  const draw = () => {
    const days = trendDays(term, idx, hist, scanDays, m);
    const W = Math.max(320, Math.min(1160, app.clientWidth - 32));
    box.querySelectorAll<HTMLElement>("[data-m]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.m === m)));
    box.querySelector<HTMLElement>(".tplot")!.innerHTML = termChart(days, fmt, W);
    bindTips(box);
  };
  box.innerHTML = `<div class="fbar"><div class="seg" role="group" aria-label="Measure">${MEASURES.map(([k, n]) => `<button type="button" data-m="${k}">${n}</button>`).join("")}</div>
</div>
<div class="card"><div class="tplot"></div>
${changes.length ? `<p class="tsteps"><span class="lab">Status</span>${changes.map((x, i) => `${i ? `<span class="meta">${x.day.slice(5)}</span> ` : `<span class="meta">${x.day}</span> `}<span class="chipst ${statusCls(x.status)}"><i></i>${esc(x.status)}</span>`).join(`<span class="meta arrow">→</span>`)}</p>` : ""}</div>`;
  box.querySelectorAll<HTMLElement>("[data-m]").forEach((b) => (b.onclick = () => {
    m = b.dataset.m as Measure;
    const u = new URL(location.href);
    if (m === "u") u.searchParams.delete("m"); else u.searchParams.set("m", m);
    history.replaceState(history.state, "", u);
    draw();
  }));
  draw();
}

/** /term?t=: the brief from the latest scan that checked the term; when no scan did, from the instant check. */
export default async function termPage() {
  const term = (new URLSearchParams(location.search).get("t") ?? "").trim().toLowerCase();
  title(term || "Term");
  if (!term) return void (app.innerHTML = `<h1>Term</h1><p class="meta">No term given. <a href="/check">Check a term</a>.</p>`);
  app.innerHTML = `<h1>${esc(term)}</h1><p class="loading">Reading the store…</p>`;
  const [got, payoff, idx, hist, days] = await Promise.all([
    loadBrief(term), load<Payoff | null>("/data/index/payoff.json").catch(() => null),
    load<TermIndex>("/data/index/terms.json").catch(() => ({} as TermIndex)),
    load<TermHistory>("/data/index/history.json").catch(() => ({} as TermHistory)),
    load<Record<string, DayMeta>>("/data/index/days.json").catch(() => ({} as Record<string, DayMeta>)),
  ]);
  if ("error" in got) return void (app.innerHTML = `<h1>${esc(term)}</h1><p class="err">${esc(got.error)}</p>`);
  const b = got.brief, r = got.live;
  const from = got.day ? `From the scan of <a href="/day/${got.day}">${got.day}</a>`
    : `The daily scan has not written a brief for this term; this one was read from the store now${r?.partial ? ` and counts ${fmt(r.counted)} of ${fmt(r.matched)} matching extensions` : ""}.`;
  const tracked = !!(idx[term] || hist[term]);
  const trend = tracked ? `<h2>Trend${help("Each day the scan checked this term. The band under the chart is the status of that day; hover it for the early score.")}</h2><div id="ttrend"></div>` : "";
  app.innerHTML = `<h1>${esc(term)}</h1><p class="sub">${from}</p>${briefHtml(b, { esc, fmt }, payoff, trend)}`;
  bindBrief(app, b);
  if (tracked) trendBlock(term, idx, hist, Object.keys(days).sort());
}
