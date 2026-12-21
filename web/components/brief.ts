/** The brief of a term (src/brief.ts) as HTML, with its buttons: on /term, on / and on /check. */
import { toast } from "../../lean";
import { prototypePrompt, type Brief } from "../../src/brief";
import type { CheckResult } from "../../src/live";
import type { Payoff } from "../../src/record";
import type { TermIndex } from "../../src/types";
import { kitSlug, starterKit, zipStore } from "../lib/kit";
import { checks, evidenceOfBrief, lateBand, reading } from "../lib/reading";
import { callHtml, checksHtml, facts, help, icon, oddsHtml, plural, signsHtml } from "./ui";
import { esc, fmt, load, q } from "../lib/site";

export type H = { esc: typeof esc; fmt: typeof fmt };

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
