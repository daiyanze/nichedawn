import type { PayoffBand } from "../../src/record";
import { esc } from "../../lean/html";
import { bandText, mustMet, MIN_ODDS, type Check, type Reading } from "../lib/reading";

/**
 * Small shared page parts.
 *
 * Pages explain themselves through layout, numbers and labels, not paragraphs. What a page still needs to
 * say in words (a definition, a caveat) goes behind this "?" button next to the heading: one click away
 * for the person who wants it, out of the way for everyone else.
 */
/** A row of facts or links, set apart by space instead of a separator glyph. Parts are HTML; empty ones are left out. */
export const facts = (parts: (string | false | null | undefined)[]) => `<span class="facts">${parts.filter(Boolean).map((p) => `<span>${p}</span>`).join("")}</span>`;

/** One chip for every status and verdict on every page: cls picks the colour (s-… or v-…). */
export const chip = (cls: string, label: string) => `<span class="chipst ${cls}"><i></i>${esc(label)}</span>`;
export const verdictChip = (v: string) => chip("v-" + v.toLowerCase(), VERDICT_LABEL[v] ?? v);

/** "1 day", "3 days": a count with its noun, never "day(s)". */
export const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);

/** The scan's verdicts in the words the pages use: the same three labels everywhere. */
export const VERDICT_LABEL: Record<string, string> = { GO: "Build now", WATCH: "Watch", SKIP: "Skip" };

/**
 * An extension's icon, loaded from Google's image server through /icon/<id> (a redirect: only the address is
 * kept, never the picture). `px` is the size on the page; an icon the scan has not seen stays an empty tile (app.ts).
 */
export const icon = (id: string, px = 20) => /^[a-p]{32}$/.test(id)
  ? `<img class="ico" src="/icon/${id}?s=${px > 24 ? 128 : 64}" width="${px}" height="${px}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
  : "";

export const help = (html: string) => `<details class="help"><summary aria-label="About this page" title="About this page">?</summary><div>${html}</div></details>`;


const LEVEL = ["none", "weak", "fair", "strong"];

/** The call of a reading, as the one loud thing on a card. */
export const callHtml = (r: Reading) => `<span class="call c-${r.tone}">${r.call}</span>`;

/** The three signs of a reading, side by side: a three-step meter and one fact each. */
export const signsHtml = (r: Reading) => `<dl class="signs">${r.signs.map((s) =>
  `<div class="sign l${s.level}"><dt>${s.label}</dt><dd><span class="seg3" role="img" aria-label="${LEVEL[s.level]}"><i></i><i></i><i></i></span><b>${esc(s.fact)}</b></dd></div>`).join("")}</dl>`;

/** What became of past launches that were this late: the reference class next to the call. */
export function oddsHtml(b: PayoffBand | null, fmt: (n: number) => string, replay = false): string {
  const link = replay ? `<a href="/replay">Replay</a>` : `<a href="/record">Track record</a>`;
  if (!b || b.n < MIN_ODDS) return `<p class="odds none"><span>Too few past launches this late to give odds yet.</span>${link}</p>`;
  return `<p class="odds"><b class="mono">${fmt(b.k1)} of ${fmt(b.n)}</b><span>launches ${bandText(b)} after the first ${replay ? "in the past year have 1,000 users today" : "reached 1,000 users"}</span>${link}</p>`;
}

const MARK = (c: Check) => (c.ok === null ? ["na", "–", "not measured"] : c.ok ? ["yes", "✓", "met"] : ["no", "✕", "not met"]);

/**
 * The start checklist. In full: one row per check with what was measured and what it takes.
 * Compact: the six marks on one line, the numbers one hover away.
 */
export function checksHtml(cs: Check[], compact = false): string {
  const { met, of } = mustMet(cs);
  const sum = `<span class="cksum${met === of ? " all" : ""}"><b class="mono">${met} of ${of}</b> must-haves</span>`;
  if (compact) return `<div class="checks compact">${sum}${cs.map((c) => { const [k, m, t] = MARK(c); return `<span class="ck ${k}${c.must ? "" : " bonus"}" title="${esc(c.fact)} (needs ${esc(c.need)})"><i aria-label="${t}">${m}</i>${c.label}</span>`; }).join("")}</div>`;
  const row = (c: Check) => { const [k, m, t] = MARK(c); return `<li class="ck ${k}"><i aria-label="${t}">${m}</i><b>${c.label}</b><span class="cf">${esc(c.fact)}</span><span class="cn">${esc(c.need)}</span></li>`; };
  return `<div class="checks">${sum}<ul>${cs.filter((c) => c.must).map(row).join("")}</ul><span class="lab">Better still</span><ul>${cs.filter((c) => !c.must).map(row).join("")}</ul></div>`;
}

/** True for a web link that leaves this site. mailto:, data: and the site's own paths are not. */
export const isExternal = (href: string, origin: string) => {
  try { const u = new URL(href, origin); return /^https?:$/.test(u.protocol) && u.origin !== origin; } catch { return false; }
};

/** The rel every outside link carries: it passes no ranking to the site it points at. */
export const EXTERNAL_REL = "nofollow noopener";

