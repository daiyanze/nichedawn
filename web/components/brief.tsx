/** The brief of a term (src/brief.ts) with its buttons: on /term and /check; its plan and prompt also on /. */
import { categoryName } from "../lib/names";
import { signal, toast, toHtml, type Child } from "../../lean";
import { prototypePrompt, type Brief } from "../../src/brief";
import type { CheckResult } from "../../src/live";
import type { Payoff } from "../../src/record";
import { kitSlug, starterKit, zipStore } from "../lib/kit";
import { checks, evidenceOfBrief, lateBand, reading } from "../lib/reading";
import { Call, Checks, Facts, Help, Icon, Odds, plural, Signs } from "./ui";
import type { TermAnswer } from "../lib/model";
import { esc, fmt, load, q, request } from "../lib/site";
import type { Fate, StoreFate } from "../../src/fate";
import { SCAN } from "../../src/config";
import { FateView } from "./fate";
import { fewSays, type Few } from "../../src/few";
import { FewMark, FewUsual } from "./few";

export type H = { esc: typeof esc; fmt: typeof fmt };

/**
 * How to build it, in three short lists: what people expect to find, where the biggest one is weak,
 * and what to be careful about. All three are read off the store data; reviews are not read.
 */
export function Plan({ b }: { b: Brief }) {
  const List = ({ xs, none }: { xs: string[]; none: string }) => (xs.length ? <ul>{xs.map((x) => <li>{x}</li>)}</ul> : <p class="meta">{none}</p>);
  const beat = [...b.weak, ...(b.gap ? [`${b.gap.name} has had no update for ${fmt(b.gap.days)} days.`] : [])];
  const careful = [...b.flags, ...(b.host ? [`Depends on ${b.host}: a change there can break it.`] : [])];
  return (
    <div class="plan">
      <section>
        <h3 class="lab" title="Words rivals put next to the term in their names: the features people expect to find">Must have</h3>
        {b.hints.length ? <p class="chips">{b.hints.map((w) => <span class="chipst s-dormant">{w}</span>)}</p> : <p class="meta">No pattern yet.</p>}
      </section>
      <section><h3 class="lab" title="Weak points of the biggest extension, read off its store page. Reviews are not read.">Beat the leader on</h3><List xs={beat} none="Nothing obvious." /></section>
      <section><h3 class="lab" title="What can get an extension for this term rejected, broken or stuck">Careful</h3><List xs={careful} none="Nothing flagged." /></section>
    </div>
  );
}

/** The plan as an HTML string, for the home page while it is still built from strings. */
export const planHtml = (b: Brief, _h?: H) => toHtml(<Plan b={b} />);

/** Download the starter kit of a term: a folder Chrome can load as it is. */
function downloadKit(b: Brief) {
  const dir = kitSlug(b.term), url = URL.createObjectURL(new Blob([zipStore(starterKit(b), dir)], { type: "application/zip" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${dir}-starter-kit.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * The brief, verdict first: the call and why, the three signs, the odds of launching this late, then how to
 * build it and who is there. `afterLead` goes right under the lead card (the trend on /term), and after it how the extensions with the term did.
 */
export function BriefView({ b, payoff, afterLead, fate, store, few }: { few?: Record<string, Few> | null; b: Brief; payoff?: Payoff | null; afterLead?: Child; fate?: Fate | null; store?: StoreFate | null }) {
  const ev = evidenceOfBrief(b), r = reading(ev);
  const when = b.entrants ? [`First launch ${fmt(b.wave_days)} ${plural(b.wave_days ?? 0, "day")} ago`, `${fmt(b.entrants)} in the last 120 days`] : ["No new extension uses this term yet"];
  const note = signal("");
  const prompt = <details><summary>Prototype prompt</summary><pre class="mono prompt" style="white-space:pre-wrap">{prototypePrompt(b)}</pre></details> as HTMLDetailsElement;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prototypePrompt(b));
      note.value = "";
      toast("Copied");
    } catch {
      // no clipboard access: open the prompt so it can be selected by hand
      prompt.open = true;
      note.value = "Copy blocked: prompt shown below";
    }
  };
  const shown = b.rivals.length;
  return (
    <>
      <div class="card lead term" title={b.reasons}>
        <div class="leadhead">
          <Call r={r} /><p class="why">{r.why}</p>
          <span class="meta"><Facts>{[<a href={`https://chromewebstore.google.com/search/${q(b.term)}`}>store search</a>, <a href={`/terms?scope=all&view=compare&t=${q(b.term)}`}>compare</a>]}</Facts></span>
        </div>
        <Signs r={r} />
        {b.entrants ? <Odds b={lateBand(payoff, b.wave_days)} fmt={fmt} replay={!!payoff?.from} /> : null}
        <p class="acts">
          <button type="button" class="primary copyp" onClick={copy}>Copy prompt</button>
          <button type="button" class="kit" title="A folder Chrome can load as it is: manifest, empty popup, the prompt and a listing draft"
            onClick={() => { downloadKit(b); note.value = "Downloaded: unzip, Load unpacked, run PROMPT.md"; }}>Starter kit (.zip)</button>
          <span class="meta small copied" aria-live="polite">{note}</span>
        </p>
        <p class="meta small"><Facts>{[...when, b.host && `about ${b.host}`, b.category && categoryName(b.category)]}</Facts></p>
      </div>
      {afterLead}
      <FateView f={fate} store={store} />
      <h2>
        Start checklist
        <Help>
          <p>The first four must all hold for the scan to call a term <b>Build now</b>: at least two publishers have a new extension that people install, the first one is not old yet, nobody owns the term, and the extensions are real. A term in a restricted category stays at Skip, and one that needs a device to test at Watch.</p>
          <p>The last two make a good moment better: followers that grow show there is room for more than one, and a weak leader can be overtaken.</p>
        </Help>
      </h2>
      <div class="card"><Checks cs={checks(ev)} /></div>
      <h2>How to build it</h2>
      <div class="card"><Plan b={b} /></div>
      <h2>Who is there</h2>
      {shown ? (
        <div class="card scroll">
          <table>
            <thead><tr><th>extension</th><th class="n">users</th><th class="n">days since launch</th><th class="n">rating (count)</th><th class="n">days since update</th></tr></thead>
            <tbody>
              {b.rivals.map((x, i) => {
                const name = <a href={`/item?id=${x.id}`}>{x.name}</a>;
                return (
                  <tr>
                    <td><Icon id={x.id} />{i ? name : <b>{name}</b>}{x.publisher_id ? <><br /><a class="meta" href={`/dev?id=${q(x.publisher_id)}`}>{x.publisher || "publisher"}</a></> : ""}</td>
                    <td class="n">{fmt(x.users)}</td><td class="n">{x.age ?? ""}</td>
                    <td class="n">{x.rating !== null && (x.ratings ?? 0) > 0 ? `${x.rating.toFixed(1)} (${fmt(x.ratings)})` : few?.[x.id] ? "(0)" : ""}<FewMark f={few?.[x.id]} /></td><td class="n">{x.updated_days ?? ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p class="meta">{fmt(b.matched)}{b.matched >= SCAN.matchCap ? " or more" : ""} {plural(b.matched, "extension has the term in its name or summary", "extensions have the term in their name or summary")}; the biggest {shown} {plural(shown, "is", "are")} shown.</p>
        </div>
      ) : <div class="card"><p class="meta">Nobody yet.</p></div>}
      {few ? <FewUsual>{b.rivals.filter((x) => few[x.id]).map((x) => <p><b translate="no">{x.name}</b><br /><span>{fewSays(few[x.id])}</span></p>)}</FewUsual> : null}
      {prompt}
    </>
  );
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
export async function loadBrief(term: string): Promise<{ brief: Brief; day?: string; history?: TermAnswer["history"]; readings?: TermAnswer["days"]; live?: CheckResult; fate?: Fate | null; store?: StoreFate | null; few?: Record<string, Few> | null } | { error: string }> {
  const kept = await load<TermAnswer>(`/api/term?t=${q(term)}`), { history, days: readings } = kept;
  if (kept.brief && kept.day) return { brief: kept.brief, day: kept.day, history, readings, fate: kept.fate, store: kept.store, few: kept.few };
  try {
    const r = (await (await request(`/api/check?term=${q(term)}`)).json()) as CheckResult & { error?: string };
    return r.error ? { error: r.error } : { brief: r.brief, history, readings, live: r, fate: r.fate, store: r.store, few: r.few };
  } catch (e) {
    return { error: String(e) };
  }
}
