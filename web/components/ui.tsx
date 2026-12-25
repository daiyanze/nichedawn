import { On } from "./on";
import type { PayoffBand } from "../../src/record";
import { Html, raw, toHtml, type Child } from "../../lean";
import { ICONS } from "./icons";
import { bandText, mustMet, MIN_ODDS, type Check, type Reading } from "../lib/reading";

/**
 * Small shared page parts, as JSX components (Chip, Help, Icon ...).
 *
 * Pages explain themselves through layout, numbers and labels, not paragraphs. What a page still needs to
 * say in words (a definition, a caveat) goes behind the "?" button next to the heading (Help): one click away
 * for the person who wants it, out of the way for everyone else.
 *
 * The lower-case functions (chip(), help() ...) give the same parts as HTML strings, for the pages still built
 * from strings (the home page) and for table cells; each is made from its component, so the two never differ.
 */

/** A row of facts or links, set apart by space instead of a separator glyph. Empty parts are left out. */
export const Facts = ({ children }: { children?: Child[] }) => (
  <span class="facts">{(children ?? []).filter((c) => c !== null && c !== undefined && c !== false && c !== "").map((c) => <span>{c}</span>)}</span>
);

/** One chip for every status and verdict on every page: cls picks the colour (s-… or v-…). */
export const Chip = ({ cls, label }: { cls: string; label: string }) => <span class={`chipst ${cls}`}><i></i>{label}</span>;
export const VerdictChip = ({ v }: { v: string }) => <Chip cls={"v-" + v.toLowerCase()} label={VERDICT_LABEL[v] ?? v} />;

/** "1 day", "3 days": a count with its noun, never "day(s)". */
export const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);

/** The scan's verdicts in the words the pages use: the same three labels everywhere. */
export const VERDICT_LABEL: Record<string, string> = { GO: "Build now", WATCH: "Watch", SKIP: "Skip" };

/**
 * An extension's icon, loaded from Google's image server through /icon/<id> (a redirect: only the address is
 * kept, never the picture). `px` is the size on the page; an icon the scan has not seen stays an empty tile (app.ts).
 */
export const Icon = ({ id, px = 20 }: { id: string; px?: number }) => (/^[a-p]{32}$/.test(id)
  ? <img class="ico" src={`/icon/${id}?s=${px > 24 ? 128 : 64}`} width={px} height={px} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
  : null);

/** Five stars of the icon kit's star in a row, 80×16, drawn once. */
const STARS = `<svg viewBox="0 0 80 16" aria-hidden="true">${[0, 16, 32, 48, 64].map((x) => `<g transform="translate(${x} 0)">${ICONS.star}</g>`).join("")}</svg>`;

/**
 * A store rating (0 to 5) as five stars filled to the rating, then the number: a cell of any rating column.
 * The number stays, so the table still reads and sorts by it; the stars only make it quicker to scan.
 */
export const Stars = ({ v }: { v: number }) => (
  <span class="stars">
    <span class="stars-bar"><Html html={STARS} /><span class="stars-on" style={`width:${Math.max(0, Math.min(5, v)) * 20}%`}><Html html={STARS} /></span></span>
    {v.toFixed(1)}
  </span>
);

/** The "?" beside a heading, with what the page needs to say in words. */
export const Help = ({ children, label = "About this page" }: { children?: Child; label?: string }) => (
  <details class="help"><summary aria-label={label} title={label}>?</summary><div>{children}</div></details>
);

const LEVEL = ["none", "weak", "fair", "strong"];

/** The call of a reading, as the one loud thing on a card. */
export const Call = ({ r }: { r: Reading }) => <span class={`call c-${r.tone}`}>{r.call}</span>;

/** The three signs of a reading, side by side: a three-step meter and one fact each. */
export const Signs = ({ r }: { r: Reading }) => (
  <dl class="signs">
    {r.signs.map((s) => (
      <div class={`sign l${s.level}`}>
        <dt>{s.label}</dt>
        <dd><span class="seg3" role="img" aria-label={LEVEL[s.level]}><i></i><i></i><i></i></span><b>{s.fact}</b></dd>
      </div>
    ))}
  </dl>
);

/** What became of past launches that were this late: the reference class next to the call. */
export function Odds({ b, fmt, replay = false }: { b: PayoffBand | null; fmt: (n: number) => string; replay?: boolean }) {
  const link = <On f={replay ? "replay" : "record"}>{replay ? <a href="/replay">Replay</a> : <a href="/record">Track record</a>}</On>;
  if (!b || b.n < MIN_ODDS) return <p class="odds none"><span>Too few past launches this late to give odds yet.</span>{link}</p>;
  return (
    <p class="odds">
      <b class="mono">{fmt(b.k1)} of {fmt(b.n)}</b>
      <span>launches {bandText(b)} after the first {replay ? "in the past year have 1,000 users today" : "reached 1,000 users"}</span>
      {link}
    </p>
  );
}

const MARK = (c: Check) => (c.ok === null ? ["na", "–", "not measured"] : c.ok ? ["yes", "✓", "met"] : ["no", "✕", "not met"]);

/**
 * The start checklist. In full: one row per check with what was measured and what it takes.
 * Compact: the six marks on one line, the numbers one hover away.
 */
export function Checks({ cs, compact = false }: { cs: Check[]; compact?: boolean }) {
  const { met, of } = mustMet(cs);
  const sum = <span class={{ cksum: true, all: met === of }}><b class="mono">{met} of {of}</b> must-haves</span>;
  if (compact) {
    return (
      <div class="checks compact">
        {sum}
        {cs.map((c) => {
          const [k, m, t] = MARK(c);
          return <span class={["ck", k, { bonus: !c.must }]} title={`${c.fact} (needs ${c.need})`}><i aria-label={t}>{m}</i>{c.label}</span>;
        })}
      </div>
    );
  }
  const Row = ({ c }: { c: Check }) => {
    const [k, m, t] = MARK(c);
    return <li class={`ck ${k}`}><i aria-label={t}>{m}</i><b>{c.label}</b><span class="cf">{c.fact}</span><span class="cn">{c.need}</span></li>;
  };
  return (
    <div class="checks">
      {sum}
      <ul>{cs.filter((c) => c.must).map((c) => <Row c={c} />)}</ul>
      <span class="lab">Better still</span>
      <ul>{cs.filter((c) => !c.must).map((c) => <Row c={c} />)}</ul>
    </div>
  );
}

// ---------------------------------------------------------------- the same parts as strings

export const facts = (parts: (string | false | null | undefined)[]) => toHtml(<Facts>{parts.map((p) => (p ? raw(p) : null))}</Facts>);
export const chip = (cls: string, label: string) => toHtml(<Chip cls={cls} label={label} />);
export const verdictChip = (v: string) => toHtml(<VerdictChip v={v} />);
export const icon = (id: string, px = 20) => (/^[a-p]{32}$/.test(id) ? toHtml(<Icon id={id} px={px} />) : "");
export const help = (html: string) => toHtml(<Help>{raw(html)}</Help>);
export const callHtml = (r: Reading) => toHtml(<Call r={r} />);
export const signsHtml = (r: Reading) => toHtml(<Signs r={r} />);
export const oddsHtml = (b: PayoffBand | null, fmt: (n: number) => string, replay = false) => toHtml(<Odds b={b} fmt={fmt} replay={replay} />);
export const checksHtml = (cs: Check[], compact = false) => toHtml(<Checks cs={cs} compact={compact} />);
