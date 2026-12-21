/**
 * The home page (/): the store today, for someone who builds extensions. One sentence says what matters,
 * the platform they build for (YouTube, WhatsApp, Shopify ...) narrows everything, and one list is shown
 * at a time, so the eye has a single place to go:
 *
 * - Taking off: extensions launched in the last 90 days that already have 1,000+ users;
 * - Marked: the terms recent scans called Build now or Watch;
 * - New terms: the latest scan's terms by early score, the call in its own column;
 * - Left open: big extensions not updated for a year, rated low, or just gone from the store;
 * - Platforms: per platform, how many of the last 90 days' launches reached 1,000 users (a click picks it).
 *
 * The platform and the list last opened are kept between visits.
 */
import { computed, effect, signal } from "../../lean";
import { PLATFORMS, TODAY, type OpenItem, type Platform, type Today, type TodayItem } from "../../src/today";
import type { DayMeta, TermIndex } from "../../src/types";
import { called, termTable, type TermSort } from "../components/termtable";
import { change } from "../components/termchart";
import { Chip, Facts, Help, Icon, plural } from "../components/ui";
import { DAYS, TERMS } from "../lib/files";
import { apply, noFilters, termsFromCsv, pickToday, type DayTerms, type Pick3, type Term } from "../lib/model";
import { kept, load, q, request, show, title } from "../lib/site";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => [DAYS, TERMS, "/data/today.json"];

/** How many past scans may fill the term picks when the newest has fewer good terms. */
const LOOK_BACK = 7;
/** Rows a list shows before "All". */
const ROWS = 12;

/** A user count as the store shows it, in full: 40,000, not 40k. */
const num = (n: number) => n.toLocaleString("en-US");
const TODAY_HIT = TODAY.hitUsers;
const pct = (k: number, n: number) => (n ? (Math.round((k / n) * 1000) / 10).toFixed(1) : "0.0");
const ago = (d: number | null) => (d === null ? "" : `${num(d)} ${plural(d, "day")}`);

/** Does a term name the platform? The platform's words, whole, in the term. */
const termOn = (term: string, key: string) => {
  const p = PLATFORMS.find((x) => x.key === key);
  const s = ` ${term.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  return !!p && p.words.some((w) => s.includes(` ${w} `));
};

const ItemName = ({ x }: { x: { id: string; name: string } }) => (
  <a class="nm" href={`/item?id=${q(x.id)}`}><Icon id={x.id} px={18} /><span translate="no">{x.name}</span></a>
);

/** Who made it, from what the store shows: how many extensions the publisher has, and its website. */
const Maker = ({ x }: { x: TodayItem }) => {
  const host = x.site ? x.site.replace(/^https?:\/\//, "").replace(/\/.*$/, "") : "";
  return <span class="maker meta"><span>{x.pubN > 1 ? `${num(x.pubN)} extensions` : "first extension"}</span>{host ? <span translate="no">{host}</span> : null}</span>;
};

/** Why an old extension is an opening, as a coloured dot and a fact. */
const Why = ({ x }: { x: OpenItem }) =>
  x.why === "gone" ? <Chip cls="s-suspected-spam" label="Left the store today" />
    : x.why === "low" ? <Chip cls="s-crowded" label={`Rated ${x.rating} from ${num(x.ratings ?? 0)}`} />
      : <Chip cls="s-dormant" label={`No update for ${ago(x.upd)}`} />;

export default async function homePage() {
  title("Nichedawn: the Chrome Web Store today", true);
  const [days, t] = await Promise.all([
    load<Record<string, DayMeta>>(DAYS),
    load<Today | null>("/data/today.json").catch(() => null),
  ]);
  const ds = Object.keys(days).sort().reverse().slice(0, LOOK_BACK);
  if (!ds.length || !t) return show(<h1>Today in the store</h1>, <p class="meta">No finished scan yet.</p>);
  const meta = days[ds[0]];

  // the terms of the latest scans, for the picks; a missing day is skipped
  const loaded: DayTerms[] = (await Promise.all(ds.map(async (day) => {
    const r = await request(`/data/runs/${day}/judged.csv`).catch(() => null);
    return r?.ok ? { day, terms: termsFromCsv(await r.text()) } : null;
  }))).filter((d): d is DayTerms => !!d);

  // the platform the visitor builds for, kept between visits; one that is no longer listed counts as none
  const saved = kept.get("platform") ?? "";
  const host = signal(t.platforms.some((p) => p.key === saved) ? saved : "");
  effect(() => kept.set("platform", host.value));
  const on = <T extends { hosts: string[] }>(rows: T[]) => (host.value ? rows.filter((x) => x.hosts.includes(host.value)) : rows);
  const plat = computed(() => t.platforms.find((p) => p.key === host.value) ?? null);
  const base = pct(t.hit, t.n90);

  // ---- the picks: the scan's best terms (on the platform, when one is chosen)
  const picks = computed(() => {
    if (!host.value) return pickToday(loaded, 3);
    const mine = loaded.map((d) => ({ day: d.day, terms: d.terms.filter((x) => termOn(x.term, host.value)) }));
    return pickToday(mine, 3);
  });
  const worthy = (p: Pick3 | undefined): p is Pick3 => !!p && p.open && p.verdict !== "SKIP";
  // ---- the users trend of each term, for the tables
  const idx = await load<TermIndex>(TERMS).catch(() => ({} as TermIndex));
  const trendDays = Object.keys(days).sort();
  const withTrend = (x: Term): Term => { const ch = change(idx[x.term]); return { ...x, users: ch.users, du: ch.du, first: ch.first }; };
  const mineOnly = (x: Term) => !host.value || termOn(x.term, host.value);
  const sort = signal<TermSort>({ key: "score", dir: -1 });
  const marksSort = signal<TermSort>({ key: "verdict", dir: -1 });

  // ---- Marked: every term a recent scan called Build now or Watch, the newest call of each, with the day it was made
  const markedOn = new Map<string, string>();
  const marks: Term[] = [];
  for (const d of loaded) for (const x of d.terms) if (called(x) && !markedOn.has(x.term)) { markedOn.set(x.term, d.day); marks.push(withTrend(x)); }
  const marked = () => marks.filter(mineOnly);
  const Marked = () => {
    const rows = marked();
    if (!rows.length) return <p class="meta">{host.value ? `No marked term about ${plat.value?.label} in the last ${plural(LOOK_BACK, "scan")}` : `No marked term in the last ${LOOK_BACK} scans`}</p>;
    return termTable(rows, { idx, ds: trendDays, sort: marksSort, call: true, extra: ["marked on", (x) => markedOn.get(x.term) ?? ""] });
  };

  // ---- New terms: the latest scan's terms with the Terms page's default filters, by early score; a marked term
  // stays even when its status is filtered out (a Dormant Watch), and the call column shows it
  const latest = (loaded[0]?.day === ds[0] ? loaded[0].terms : []).map(withTrend);
  const shown = new Set(apply(latest, noFilters()));
  const ranked = () => latest.filter((x) => (called(x) || shown.has(x)) && mineOnly(x));
  const Ranked = () => {
    const rows = ranked();
    if (!rows.length) return <p class="meta">{host.value ? `No term about ${plat.value?.label} in the latest scan` : "No term in the latest scan"}</p>;
    return termTable(rows, { idx, ds: trendDays, sort, call: true });
  };

  // ---- one line on top, a fact and no more: the chosen platform's count, else the scan's best term
  const Lede = () => {
    const p = plat.value;
    if (p) return <p class="lede">{`${p.label}: ${num(p.n90)} launched in 90 days, ${p.hit ? num(p.hit) : "none"} past 1,000 users`}</p>;
    const lead = picks.value[0];
    return <p class="lede">{worthy(lead) ? `${lead.verdict === "GO" ? "Build now" : "Worth a look today"}: ${lead.term}` : "No new term worth building today"}</p>;
  };

  // ---- where new extensions take off: a row per platform, the chosen one lit; a click picks it
  const top = Math.max(...t.platforms.map((p) => p.hit / p.n90), 1e-9);
  const choose = (k: string) => (host.value = host.value === k ? "" : k);
  const PlatformRow = ({ p }: { p: Platform }) => (
    <tr class={() => ({ pickrow: true, on: host.value === p.key })} onClick={() => choose(p.key)} tabindex="0"
      onKeyDown={(e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(p.key); } }}>
      <td>{p.label}</td>
      <td class="n">{num(p.n90)}</td>
      <td class="n">{num(p.hit)}</td>
      <td class="rate"><span class="rbar"><i style={`width:${p.hit ? Math.max(4, (p.hit / p.n90 / top) * 100) : 0}%`}></i></span><span class={{ n: true, meta: !p.hit }}>{pct(p.hit, p.n90)}%</span></td>
      <td class="n hide-s meta">{num(p.open)}</td>
    </tr>
  );

  const PILLS = [...t.platforms].sort((a, b) => b.n90 - a.n90).slice(0, 10);
  const Pill = ({ k, label }: { k: string; label: string }) => (
    <button type="button" class="pill" aria-pressed={() => String(host.value === k)} onClick={() => (host.value = k)}>{label}</button>
  );

  // ---- one view at a time: the four lists are tabs, the last one opened is kept
  type View = "rising" | "marked" | "terms" | "open" | "platforms";
  const VIEWS: View[] = ["rising", "marked", "terms", "open", "platforms"];
  const want = new URLSearchParams(location.search).get("view") ?? kept.get("homeview") ?? "";
  const view = signal<View>((VIEWS as string[]).includes(want) ? (want as View) : "rising");
  effect(() => kept.set("homeview", view.value));
  const count: Record<View, () => number> = {
    rising: () => on(t.rising).length, marked: () => marked().length, terms: () => ranked().length, open: () => on(t.open).length, platforms: () => t.platforms.length,
  };
  const NAMES: Record<View, string> = { rising: "Taking off", marked: "Marked", terms: "New terms", open: "Left open", platforms: "Platforms" };
  const Tab = ({ v }: { v: View }) => (
    <button type="button" role="tab" aria-pressed={() => String(view.value === v)} aria-selected={() => String(view.value === v)} onClick={() => (view.value = v)}>
      {NAMES[v]} <span class="meta">{() => num(count[v]())}</span>
    </button>
  );

  const Rising = () => {
    const rows = on(t.rising);
    if (!rows.length) return <p class="meta">None in the last 90 days.</p>;
    return (
      <table class="rows">
        <thead><tr><th>Extension</th><th class="n">Users</th><th class="n">Live for</th><th class="n hide-s">A day</th><th class="hide-s">Who made it</th></tr></thead>
        <tbody>{rows.slice(0, ROWS).map((x) => (
          <tr><td><ItemName x={x} /></td><td class="n">{num(x.users)}</td><td class="n">{ago(x.age)}</td><td class="n hide-s meta">{x.age ? `+${num(Math.round(x.users / Math.max(1, x.age)))}` : ""}</td><td class="hide-s"><Maker x={x} /></td></tr>
        ))}</tbody>
      </table>
    );
  };
  const Open = () => {
    const rows = on(t.open);
    if (!rows.length) return <p class="meta">None.</p>;
    return (
      <table class="rows">
        <thead><tr><th>Extension</th><th class="n">Users</th><th>Why</th></tr></thead>
        <tbody>{rows.slice(0, ROWS).map((x) => <tr><td><ItemName x={x} /></td><td class="n">{num(x.users)}</td><td><Why x={x} /></td></tr>)}</tbody>
      </table>
    );
  };
  const Platforms = () => (
    <table class="rows plat">
      <thead><tr><th>Platform</th><th class="n">Launches</th><th class="n">1,000+</th><th>Rate</th><th class="n hide-s">Left open</th></tr></thead>
      <tbody>{t.platforms.map((p) => <PlatformRow p={p} />)}</tbody>
    </table>
  );
  const NOTE: Record<View, () => string> = {
    rising: () => "Launched in the last 90 days, 1,000+ users",
    marked: () => `Called Build now or Watch in the last ${LOOK_BACK} scans`,
    terms: () => (meta ? `The latest scan by early score, ${num(meta.checked)} checked` : "The latest scan by early score"),
    open: () => "10,000+ users, no update for a year, rated under 3.5, or gone today",
    platforms: () => `Share of 90-day launches at 1,000+ users, ${base}% store-wide`,
  };
  // the full lists behind two tabs, opened with the same filter: 90 days and 1,000+ users, the platform's word for terms
  const word = () => PLATFORMS.find((x) => x.key === host.value)?.words[0] ?? "";
  const MORE: Partial<Record<View, () => [string, string]>> = {
    rising: () => [`/store?b=new&d=90&f.users=${TODAY_HIT}..`, "Store activity"],
    terms: () => [word() ? `/terms?q=${q(word())}` : "/terms", "All terms"],
  };

  show(
    <div class="hero">
      <h1>Today in the store<Help><p>Everything here is read off public Chrome Web Store pages. A platform is the site or app an extension is built for, found by its name: an extension called “Notifier for WhatsApp” counts for WhatsApp.</p><p><b>Taking off</b>: launched in the last 90 days and already at 1,000+ users. <b>Left open</b>: 10,000 to 1,000,000 users, and no update for a year or a rating under 3.5, or gone from the store today. User counts are rounded by the store.</p></Help></h1>
      <Facts>{[`Scan of ${t.day}`, meta ? `${num(meta.new)} new` : "", meta ? `${num(meta.gone)} left` : ""]}</Facts>
    </div>,
    () => <Lede />,
    <div class="fbar prefs" role="group" aria-label="Your platform">
      <span class="lab">I build for</span>
      <Pill k="" label="Any" />
      {PILLS.map((p) => <Pill k={p.key} label={p.label} />)}
      {() => (host.value && !PILLS.some((p) => p.key === host.value) ? <Pill k={host.value} label={plat.value?.label ?? host.value} /> : null)}
    </div>,
    <section class="home">
      <div class="seg hometabs" role="tablist" aria-label="View">{VIEWS.map((v) => <Tab v={v} />)}</div>
      {() => {
        // the lists are called here, not drawn as components: a component runs once, so what it reads (the platform)
        // would not redraw it; called inside this function, the platform is read here and a change redraws the list
        const v = view.value, more = MORE[v]?.();
        return (
          <div class="homeview">
            <p class="meta note">{NOTE[v]()}{more ? <a class="more" href={more[0]}>{more[1]}</a> : null}</p>
            {v === "rising" ? Rising() : v === "marked" ? Marked() : v === "terms" ? Ranked() : v === "open" ? Open() : Platforms()}
          </div>
        );
      }}
    </section>,
  );
}
