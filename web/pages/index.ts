/**
 * The home page (/): for someone who has never seen the site. It answers "what should I build today?"
 * verdict first: the best term of the latest scans with its call, the three signs behind it, the odds
 * of launching this late and how to build it; then the next two, and how past calls turned out.
 * Nothing has to be filtered or sorted to get there. Everything else on the site is one link away.
 */
import { toast } from "../../lean";
import { prototypePrompt, type Brief } from "../../src/brief";
import type { Payoff, TrackRecord } from "../../src/record";
import type { DayMeta } from "../../src/types";
import { copyWhenReady, loadBrief, planHtml } from "../components/brief";
import { checks, evidenceOfTerm, lateBand, reading } from "../lib/reading";
import { callHtml, checksHtml, help, oddsHtml, signsHtml } from "../components/ui";
import { hasPrefs, NO_PREFS, pickToday, plain, prefsFromText, prefsToText, termsFromCsv, type DayTerms, type Pick3, type Prefs } from "../lib/model";
import { app, esc, fmt, go, kept, load, q, request, title } from "../lib/site";
import { DAYS, PAYOFF, RECORD } from "../lib/files";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => [DAYS, PAYOFF, RECORD];

/** How many past scans may fill the three places when the newest has fewer good terms. */
const LOOK_BACK = 7;

export default async function homePage() {
  title("Nichedawn: what to build today", true);
  const days = await load<Record<string, DayMeta>>("/data/index/days.json");
  const ds = Object.keys(days).sort().reverse().slice(0, LOOK_BACK);
  const head = `<div class="hero"><h1>What to build today${help("<p><b>Build now</b>, <b>Watch</b> or <b>Skip</b> is the scan\u2019s call for a term, made from three signs: <b>Demand</b> (is the leading extension gaining users), <b>Room</b> (how small or weak the biggest one still is) and <b>Timing</b> (days left before a new launch counts as late).</p><p>The odds line counts what became of earlier launches that were as late as yours would be. Every call is kept and read again 7, 30 and 90 days later on the track record.</p><p>All of it is read off public store pages. User counts are rounded by the store, and reviews are not read.</p>")}</h1></div>`;
  if (!ds.length) return void (app.innerHTML = head + "<p class='meta'>No finished scan yet.</p>");

  const loaded: DayTerms[] = (await Promise.all(ds.map(async (day) => {
    const r = await request(`/data/runs/${day}/judged.csv`).catch(() => null);
    return r?.ok ? { day, terms: termsFromCsv(await r.text()) } : null;
  }))).filter((d): d is DayTerms => !!d);
  let prefs: Prefs = prefsFromText(kept.get("prefs"));
  // The products a visitor can say they know: the ones today's buildable terms are about, most terms first.
  const known = new Map<string, number>();
  for (const d of loaded) for (const t of d.terms) if (t.theme !== "Other" && t.entrants > 0 && (t.status === "New" || t.status === "Heating")) known.set(t.theme, (known.get(t.theme) ?? 0) + 1);
  const themes = [...known].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 8).map(([n]) => n);
  prefs.themes = prefs.themes.filter((t) => themes.includes(t));
  const TIME: [number, string][] = [[0, "Any"], [2, "A weekend"], [7, "A week"]];
  const RIVALS: [number, string][] = [[Infinity, "Any"], [1, "≤ 1"], [5, "≤ 5"]];
  const latest = ds[0], total = loaded[0]?.day === latest ? loaded[0].terms.length : 0;

  // briefs of the days the picks can come from, and what the calls are measured against
  const [briefs, payoff, rec] = await Promise.all([
    Promise.all(loaded.map(async (d) => [d.day, await load<Record<string, Brief>>(`/data/runs/${d.day}/briefs.json`).catch(() => ({} as Record<string, Brief>))] as const)).then((x) => new Map(x)),
    load<Payoff | null>("/data/index/payoff.json").catch(() => null),
    load<TrackRecord | null>("/data/record.json").catch(() => null),
  ]);

  const card = (t: Pick3, i: number) => {
    const p = plain(t), b = briefs.get(t.day)?.[t.term], ev = evidenceOfTerm(t, b), r = reading(ev), lead = i === 0;
    // a pick from an older scan is called by where it stands now: a window that has closed since is a skip
    if (!t.open && r.tone !== "skip") Object.assign(r, { call: "Skip", tone: "skip", why: "The early window has closed: later copies usually stay small." });
    return `<article class="card pick${lead ? " lead" : ""}${t.open ? "" : " shut"}${t.fits ? " fit" : ""}" data-term="${esc(t.term)}" title="${esc(p.now)}">
<div class="leadhead">${callHtml(r)}<h2><a href="/term?t=${q(t.term)}" translate="no">${esc(t.term)}</a></h2></div>
<p class="why">${esc(r.why)}</p>
${signsHtml(r)}
${lead ? checksHtml(checks(ev), true) : ""}
${lead ? oddsHtml(lateBand(payoff, t.age), fmt, !!payoff?.from) : ""}
${lead && b ? planHtml(b, { esc, fmt }) : ""}
<div class="acts"><button type="button" class="${r.tone === "skip" ? "" : "primary "}copy">Copy prompt</button><a class="btn" href="/term?t=${q(t.term)}">Brief</a><span class="meta small note" aria-live="polite">${t.fits ? `<span class="moved">for you</span> ` : ""}${t.day === latest ? "" : `scan ${t.day.slice(5)}`}</span></div></article>`;
  };

  // how past calls turned out, in one line: the calls made, and how many could be read again a week later
  const due7 = rec ? [...rec.checkpoints.GO, ...rec.checkpoints.WATCH].filter((c) => c.days === 7) : [];
  const read7 = due7.reduce((a, c) => a + c.measured, 0), k1 = due7.reduce((a, c) => a + c.k1, 0);
  const first7 = rec ? new Date(Date.parse(rec.from) + 7 * 864e5).toISOString().slice(0, 10) : "";
  const score = rec ? `<a class="scored" href="/record"><span class="lab">Scored in public</span><b class="mono">${fmt(rec.flagged)}</b><span>call${rec.flagged === 1 ? "" : "s"} since ${rec.from}</span>${read7 ? `<b class="mono">${fmt(k1)} of ${fmt(read7)}</b><span>at 1,000+ users a week later</span>` : `<span class="meta">first results ${first7}</span>`}<span class="go">Track record</span></a>` : "";

  app.innerHTML = `${head}
<div class="fbar rows prefs" role="group" aria-label="Pick for me">
${themes.length ? `<div class="frow"><span class="lab">I know</span><span class="fgroup">${themes.map((n) => `<button type="button" class="pill" data-theme="${esc(n)}">${esc(n)}</button>`).join("")}</span></div>` : ""}
<div class="frow"><span class="lab" title="How long you need to build: picks with at least that many days left come first">Time</span><span class="fgroup">${TIME.map(([v, n]) => `<button type="button" class="pill" data-time="${v}">${n}</button>`).join("")}</span>
<span class="lab" title="The most extensions you are willing to be up against">Rivals</span><span class="fgroup">${RIVALS.map(([v, n]) => `<button type="button" class="pill" data-rivals="${v}">${n}</button>`).join("")}</span>
<span class="right"><span id="hfit" class="meta small mono" aria-live="polite"></span><button type="button" id="hreset">Reset</button></span></div></div>
<div id="picks"></div>
${score}
<div class="fbar"><form id="hcheck" class="acts grow"><input type="search" id="hq" placeholder="Check an idea" aria-label="A term to check" required><button type="submit">Check</button></form>
<span class="right"><a class="btn" href="/terms">All ${total ? fmt(total) + " " : ""}terms</a><a class="btn" href="/week">This week</a></span></div>`;

  const box = document.getElementById("picks")!;
  function draw() {
    const picks = pickToday(loaded, 3, prefs);
    // a pick leads only when the scan calls it worth building or watching; on a day without one, the page says so
    const top = picks[0]?.open && picks[0].verdict !== "SKIP" ? 1 : 0;
    box.innerHTML = picks.length ? `${top ? card(picks[0], 0) : `<div class="card quiet"><b>Nothing worth building today.</b><span class="meta">The closest calls:</span></div>`}${picks.length > top ? `<div class="picks">${picks.slice(top).map((t, i) => card(t, i + 1)).join("")}</div>` : ""}` : `<div class="card"><p><b>Nothing new and open today.</b> Check an idea of your own below.</p></div>`;
    app.querySelectorAll<HTMLElement>("[data-theme]").forEach((b) => b.setAttribute("aria-pressed", String(prefs.themes.includes(b.dataset.theme!))));
    app.querySelectorAll<HTMLElement>("[data-time]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.time) === prefs.needDays)));
    app.querySelectorAll<HTMLElement>("[data-rivals]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.rivals) === prefs.maxRivals)));
    (document.getElementById("hreset") as HTMLButtonElement).disabled = !hasPrefs(prefs);
    document.getElementById("hfit")!.textContent = hasPrefs(prefs) ? `${picks.filter((t) => t.fits).length} of ${picks.length} match` : "";
    app.querySelectorAll<HTMLElement>(".pick").forEach((el) => {
      const btn = el.querySelector<HTMLButtonElement>(".copy")!, note = el.querySelector<HTMLElement>(".note")!, term = el.dataset.term!;
      btn.onclick = async () => {
        btn.disabled = true;
        note.textContent = "…";
        const got = loadBrief(term);
        const prompt = got.then((g) => { if ("error" in g) throw new Error(g.error); return prototypePrompt(g.brief); });
        try {
          await copyWhenReady(prompt);
          note.textContent = "";
          toast("Copied");
        } catch {
          const g = await got.catch((e) => ({ error: String(e) }));
          // the brief could not be had, or the browser gave no clipboard: the brief page has the prompt in full
          note.textContent = "error" in g ? "No brief yet" : "Copy blocked: open the brief";
          note.title = "error" in g ? g.error : "The browser gave no clipboard access. The brief page has the prompt in full.";
        }
        btn.disabled = false;
      };
    });
  }
  const set = (change: () => void) => {
    change();
    kept.set("prefs", prefsToText(prefs));
    draw();
  };
  app.querySelectorAll<HTMLElement>("[data-theme]").forEach((b) => (b.onclick = () => set(() => { const t = b.dataset.theme!; prefs.themes = prefs.themes.includes(t) ? prefs.themes.filter((x) => x !== t) : [...prefs.themes, t]; })));
  app.querySelectorAll<HTMLElement>("[data-time]").forEach((b) => (b.onclick = () => set(() => { prefs.needDays = Number(b.dataset.time); })));
  app.querySelectorAll<HTMLElement>("[data-rivals]").forEach((b) => (b.onclick = () => set(() => { prefs.maxRivals = Number(b.dataset.rivals); })));
  document.getElementById("hreset")!.onclick = () => set(() => { prefs = { ...NO_PREFS }; });
  draw();
  (document.getElementById("hcheck") as HTMLFormElement).onsubmit = (e) => {
    e.preventDefault();
    const v = (document.getElementById("hq") as HTMLInputElement).value.trim();
    if (v) go(`/check?t=${q(v)}`);
  };
}
