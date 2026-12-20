/**
 * The term page (/term?t=): the one-page brief of a term with its "copy prototype prompt" button,
 * and the Wins page (/wins): extensions built from terms found here, with their users over time.
 */
import { toast } from "../lean";
import { prototypePrompt, type Brief } from "../src/brief";
import type { CheckResult } from "../src/live";
import type { Payoff } from "../src/record";
import type { DayMeta, TermIndex, Win } from "../src/types";
import type { TermHistory } from "./model";
import { MEASURES, statusChanges, statusCls, termChart, trendDays, type Measure } from "./termchart";
import { kitSlug, starterKit, zipStore } from "./kit";
import { checks, evidenceOfBrief, lateBand, reading } from "./reading";
import { callHtml, checksHtml, facts, help, icon, oddsHtml, plural, signsHtml } from "./ui";
import { app, bindTips, esc, fmt, load, q, title } from "./site";

const storePage = (id: string) => `https://chromewebstore.google.com/detail/x/${id}`;
type H = { esc: typeof esc; fmt: typeof fmt };

/**
 * How to build it, in three short lists: what people expect to find, where the biggest one is weak,
 * and what to be careful about. All three are read off the store data; reviews are not read.
 */
export function planHtml(b: Brief, { esc, fmt }: H): string {
  const list = (xs: string[], none: string) => (xs.length ? `<ul>${xs.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="meta">${none}</p>`);
  const beat = [...b.weak, ...(b.gap ? [`${b.gap.name} has had no update for ${fmt(b.gap.days)} days.`] : [])];
  const careful = [...b.flags, ...(b.host ? [`Depends on ${b.host}: a change there can break it.`] : [])];
  return `<div class="plan">
<section><h3 class="lab" title="Words rivals put next to the term in their names: the features people expect to find">Must have</h3>${b.hints.length ? `<p class="chips">${b.hints.map((w) => `<span class="chipst s-dormant">${esc(w)}</span>`).join("")}</p>` : `<p class="meta">No pattern yet.</p>`}</section>
<section><h3 class="lab" title="Weak points of the biggest extension, read off its store page. Reviews are not read.">Beat the leader on</h3>${list(beat, "Nothing obvious.")}</section>
<section><h3 class="lab" title="What can get an extension for this term rejected, broken or stuck">Careful</h3>${list(careful, "Nothing flagged.")}</section></div>`;
}

/**
 * The brief as HTML, verdict first: the call and why, the three signs, the odds of launching this late,
 * then how to build it and who is there. Call bindBrief on the container afterwards to make the buttons work.
 */
export function briefHtml(b: Brief, { esc, fmt }: H, payoff?: Payoff | null, afterLead = ""): string {
  const ev = evidenceOfBrief(b), r = reading(ev);
  const when = b.entrants ? [`First launch ${fmt(b.wave_days)} ${plural(b.wave_days ?? 0, "day")} ago`, `${fmt(b.entrants)} in the last 120 days`] : ["No new extension uses this term yet"];
  const rows = b.rivals.map((r, i) => `<tr><td>${icon(r.id)}${i ? "" : "<b>"}<a href="/item?id=${r.id}">${esc(r.name)}</a>${i ? "" : "</b>"}${r.publisher_id ? `<br><a class="meta" href="/dev?id=${q(r.publisher_id)}">${esc(r.publisher || "publisher")}</a>` : ""}</td>
<td class="n">${fmt(r.users)}</td><td class="n">${r.age ?? ""}</td><td class="n">${r.rating !== null && (r.ratings ?? 0) > 0 ? `${r.rating.toFixed(1)} (${fmt(r.ratings)})` : ""}</td><td class="n">${r.updated_days ?? ""}</td></tr>`);
  return `<div class="card lead term" title="${esc(b.reasons)}"><div class="leadhead">${callHtml(r)}<p class="why">${esc(r.why)}</p>
<span class="meta">${facts([`<a href="https://chromewebstore.google.com/search/${q(b.term)}">store search</a>`, `<a href="/terms?scope=all&view=compare&t=${q(b.term)}">compare</a>`])}</span></div>
${signsHtml(r)}
${b.entrants ? oddsHtml(lateBand(payoff, b.wave_days), fmt, !!payoff?.from) : ""}
<p class="acts"><button type="button" class="primary copyp">Copy prompt</button><button type="button" class="kit" title="A folder Chrome can load as it is: manifest, empty popup, the prompt and a listing draft">Starter kit (.zip)</button><span class="meta small copied" aria-live="polite"></span></p>
<p class="meta small">${facts([...when.map(esc), b.host && `about ${esc(b.host)}`, b.category && `<span translate="no">${esc(b.category)}</span>`])}</p></div>
${afterLead}
<h2>Start checklist${help("<p>The first four must all hold for the scan to call a term <b>Build now</b>: the term is new, people are installing, nobody owns it yet, and the entrants are real. They come from waves watched in the store in late 2026 and will be tuned against the track record.</p><p>The last two make a good moment better: followers that grow show there is room for more than one, and a weak leader can be overtaken.</p>")}</h2>
<div class="card">${checksHtml(checks(ev))}</div>
<h2>How to build it</h2>
<div class="card">${planHtml(b, { esc, fmt })}</div>
<h2>Who is there</h2>
${rows.length ? `<div class="card scroll"><table><thead><tr><th>extension</th><th class="n">users</th><th class="n">days since launch</th><th class="n">rating (count)</th><th class="n">days since update</th></tr></thead><tbody>${rows.join("")}</tbody></table>
<p class="meta">${fmt(b.matched)} ${plural(b.matched, "extension has the term in its name", "extensions have the term in their name")}; the biggest ${rows.length} ${plural(rows.length, "is", "are")} shown.</p></div>` : "<div class='card'><p class='meta'>Nobody yet.</p></div>"}
<details><summary>Prototype prompt</summary><pre class="mono prompt" style="white-space:pre-wrap">${esc(prototypePrompt(b))}</pre></details>`;
}

export function bindBrief(root: ParentNode, b: Brief) {
  const btn = root.querySelector<HTMLButtonElement>(".copyp"), note = root.querySelector<HTMLElement>(".copied");
  const kit = root.querySelector<HTMLButtonElement>(".kit");
  if (kit && note) kit.onclick = () => {
    const dir = kitSlug(b.term), url = URL.createObjectURL(new Blob([zipStore(starterKit(b), dir)], { type: "application/zip" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${dir}-starter-kit.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    note.textContent = "Downloaded: unzip, Load unpacked, run PROMPT.md";
  };
  if (!btn || !note) return;
  btn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(prototypePrompt(b));
      note.textContent = "";
      toast("Copied");
    } catch {
      // no clipboard access: open the prompt so it can be selected by hand
      root.querySelector("details")?.setAttribute("open", "");
      note.textContent = "Copy blocked: prompt shown below";
    }
  };
}

/**
 * Copy text that is still being fetched. The clipboard is claimed at once, inside the click, and filled
 * when the text arrives: browsers (Safari above all) refuse a copy that starts after the click has passed.
 */
export async function copyWhenReady(text: Promise<string>): Promise<void> {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      return await navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((t) => new Blob([t], { type: "text/plain" })) })]);
    } catch { /* a browser that takes no promise here: try the plain way below */ }
  }
  await navigator.clipboard.writeText(await text);
}

/**
 * The brief of a term: from the latest scan that checked it, else read from the store now (which can
 * take up to a minute). `day` is set in the first case, `live` in the second.
 */
export async function loadBrief(term: string): Promise<{ brief: Brief; day?: string; live?: CheckResult } | { error: string }> {
  const day = Object.keys((await load<TermIndex>("/data/index/terms.json"))[term] ?? {}).sort().pop();
  if (day) {
    const b = (await load<Record<string, Brief>>(`/data/runs/${day}/briefs.json`).catch(() => ({} as Record<string, Brief>)))[term];
    if (b) return { brief: b, day };
  }
  try {
    const r = (await (await fetch(`/api/check?term=${q(term)}`)).json()) as CheckResult & { error?: string };
    return r.error ? { error: r.error } : { brief: r.brief, live: r };
  } catch (e) {
    return { error: String(e) };
  }
}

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
export async function termPage() {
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

/** /wins: extensions built from a term found here (config.BUILT), with their users since the scan started following them. */
export async function winsPage() {
  const [wins, idx] = await Promise.all([
    load<Record<string, Win>>("/data/index/wins.json").catch(() => ({} as Record<string, Win>)),
    load<TermIndex>("/data/index/terms.json"),
  ]);
  title("Wins");
  const iso = (t: number | null) => (t ? new Date(t * 1000).toISOString().slice(0, 10) : "");
  const rows = Object.entries(wins).map(([id, w]) => {
    const ds = Object.keys(w.users).sort(), now = w.users[ds[ds.length - 1]] ?? 0, first = w.users[ds[0]] ?? 0;
    const found = Object.keys(idx[w.term] ?? {}).sort()[0] ?? "";
    const launched = iso(w.created);
    const lag = found && launched ? Math.round((Date.parse(launched) - Date.parse(found)) / 864e5) : null;
    return { now, html: `<tr><td><a href="${storePage(id)}">${esc(w.name)}</a>${w.note ? `<br><span class="meta">${esc(w.note)}</span>` : ""}</td>
<td><a class="t" href="/term?t=${q(w.term)}">${esc(w.term)}</a></td><td class="mono">${found}</td><td class="mono">${launched}</td><td class="n">${lag === null ? "" : lag}</td>
<td class="n">${fmt(now)}</td><td class="n">${ds.length > 1 ? `${now >= first ? "+" : ""}${fmt(now - first)} in ${ds.length} days` : ""}</td></tr>` };
  }).sort((a, b) => b.now - a.now);
  app.innerHTML = `<h1>Wins</h1>
${rows.length ? `<div class="card scroll"><table><thead><tr><th>extension</th><th>term</th><th>term first seen</th><th>launched</th><th class="n">days after the term</th><th class="n">users</th><th class="n">change</th></tr></thead><tbody>${rows.map((r) => r.html).join("")}</tbody></table></div>`
    : `<div class="card"><p>Nothing here yet.</p><p class="meta">Built an extension from a term on this site? Add its id and the term to <code>BUILT</code> in <code>src/config.ts</code>; it shows up after the next scan.</p></div>`}`;
}
