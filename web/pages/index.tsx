/**
 * The home page (/): the store today, for someone who builds extensions. One sentence says what matters,
 * the platform they build for (YouTube, WhatsApp, Shopify ...) narrows everything, and one list is shown
 * at a time, so the eye has a single place to go:
 *
 * - Taking off: extensions launched in the last 90 days that already have 1,000+ users;
 * - New terms: the scan's lead pick when it is worth building (call, why, prompt), then the latest scan's terms by early score;
 * - Left open: big extensions not updated for a year, rated low, or just gone from the store;
 * - Platforms: per platform, how many of the last 90 days' launches reached 1,000 users (a click picks it).
 *
 * The platform and the list last opened are kept between visits.
 */
import { computed, effect, signal, toast } from "../../lean";
import { prototypePrompt, type Brief } from "../../src/brief";
import { PLATFORMS, TODAY, type OpenItem, type Platform, type Today, type TodayItem } from "../../src/today";
import type { DayMeta } from "../../src/types";
import { statusCls } from "../components/termchart";
import { copyWhenReady, loadBrief } from "../components/brief";
import { Call, Chip, Facts, Help, Icon, plural, VERDICT_LABEL } from "../components/ui";
import { DAYS } from "../lib/files";
import { apply, noFilters, termsFromCsv, pickToday, type DayTerms, type Pick3 } from "../lib/model";
import { evidenceOfTerm, reading } from "../lib/reading";
import { kept, load, q, request, show, title } from "../lib/site";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => [DAYS, "/data/today.json"];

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
  // ---- the lead pick's card: the call, why, and the prompt to start from
  const briefs = new Map(await Promise.all(loaded.map(async (d) =>
    [d.day, await load<Record<string, Brief>>(`/data/runs/${d.day}/briefs.json`).catch(() => ({} as Record<string, Brief>))] as const)));
  const copy = async (term: string, btn: HTMLButtonElement) => {
    btn.disabled = true;
    const got = loadBrief(term);
    try {
      await copyWhenReady(got.then((g) => { if ("error" in g) throw new Error(g.error); return prototypePrompt(g.brief); }));
      toast("Copied");
    } catch {
      const g = await got.catch((e) => ({ error: String(e) }));
      toast("error" in g ? "No brief yet" : "Copy blocked: open the brief");
    }
    btn.disabled = false;
  };
  const worthy = (p: Pick3 | undefined): p is Pick3 => !!p && p.open && p.verdict !== "SKIP";
  const Lead = () => {
    const lead = picks.value[0];
    if (!worthy(lead)) return null;
    const r = reading(evidenceOfTerm(lead, briefs.get(lead.day)?.[lead.term]));
    return (
      <div class="tlead">
        <div class="leadhead"><Call r={r} /><h3><a href={`/term?t=${q(lead.term)}`} translate="no">{lead.term}</a></h3></div>
        <p class="why">{r.why}</p>
        <div class="acts"><button type="button" class="primary" onClick={(e: MouseEvent) => copy(lead.term, e.currentTarget as HTMLButtonElement)}>Copy prompt</button><a class="btn" href={`/term?t=${q(lead.term)}`}>Brief</a></div>
      </div>
    );
  };
  // ---- New terms: the latest scan's terms in the order of the early score, as on the Terms page
  const latest = loaded[0]?.day === ds[0] ? loaded[0].terms : [];
  const called = (x: { verdict: string }) => (x.verdict === "GO" ? 2 : x.verdict === "WATCH" ? 1 : 0);
  // the Terms page's default filters, but a term the scan marked stays even when its status is filtered out (a Dormant Watch)
  const shown = new Set(apply(latest, noFilters()));
  const ranked = () => latest.filter((x) => (called(x) || shown.has(x)) && (!host.value || termOn(x.term, host.value)))
    // the terms the scan marked (Build now, then Watch) come first, then the rest by early score
    .sort((a, b) => called(b) - called(a) || b.score - a.score);
  const Ranked = () => {
    const rows = ranked();
    if (!rows.length) return <p class="meta">{host.value ? `No term about ${plat.value?.label} in the latest scan` : "No term in the latest scan"}</p>;
    return (
      <table class="rows terms">
        <thead><tr><th>Term</th><th>Call</th><th>Status</th><th class="n">Score</th><th class="n hide-s">First seen</th><th class="n hide-s">Entrants</th><th class="n">Leader users</th><th class="n hide-s">Leader a day</th></tr></thead>
        <tbody>{rows.slice(0, ROWS).map((x) => (
          <tr>
            <td><a class="nm" href={`/term?t=${q(x.term)}`}><span translate="no">{x.term}</span></a></td>
            <td class="nowrap">{called(x) ? <b>{VERDICT_LABEL[x.verdict]}</b> : ""}</td>
            <td><Chip cls={statusCls(x.status)} label={x.status} /></td>
            <td class="n"><b class="score">{x.score}</b></td>
            <td class="n hide-s">{x.entrants ? ago(Math.round(x.age)) : ""}</td>
            <td class="n hide-s">{num(x.entrants)}</td>
            <td class="n">{x.leaderUsers ? num(x.leaderUsers) : ""}</td>
            <td class="n hide-s meta">{x.pace ? `+${num(Math.round(x.pace))}` : ""}</td>
          </tr>
        ))}</tbody>
      </table>
    );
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
  type View = "rising" | "terms" | "open" | "platforms";
  const VIEWS: View[] = ["rising", "terms", "open", "platforms"];
  const want = new URLSearchParams(location.search).get("view") ?? kept.get("homeview") ?? "";
  const view = signal<View>((VIEWS as string[]).includes(want) ? (want as View) : "rising");
  effect(() => kept.set("homeview", view.value));
  const count: Record<View, () => number> = {
    rising: () => on(t.rising).length, terms: () => ranked().length, open: () => on(t.open).length, platforms: () => t.platforms.length,
  };
  const NAMES: Record<View, string> = { rising: "Taking off", terms: "New terms", open: "Left open", platforms: "Platforms" };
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
    terms: () => (meta ? `Marked terms first, then by early score, ${num(meta.checked)} checked` : "Marked terms first, then by early score"),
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
            {v === "rising" ? Rising() : v === "terms" ? <>{Lead()}{Ranked()}</> : v === "open" ? Open() : Platforms()}
          </div>
        );
      }}
    </section>,
  );
}
