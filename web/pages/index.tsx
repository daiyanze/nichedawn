/**
 * Today (/app), the first page of the app: the store today, for someone who builds extensions. The platform they build for
 * (YouTube, WhatsApp, Shopify ...) narrows everything, and one list is shown at a time, so the eye has a
 * single place to go:
 *
 * - Taking off: extensions launched in the last 90 days that already have 1,000+ users;
 * - Marked: the terms recent scans called Build now or Watch;
 * - New terms: the latest scan's terms by early score, the call in its own column;
 * - Left open: big extensions not updated for a year, rated low, or just gone from the store;
 * - Platforms: per platform, how many of the last 90 days' launches reached 1,000 users (a click picks it).
 *
 * The platform and the list last opened are kept between visits.
 */
import { computed, effect, signal, untrack } from "../../lean";
import { PLATFORMS, TODAY, type OpenItem, type Platform, type TodayAnswer, type TodayItem } from "../../src/today";
import { SHOWN, type MarksAnswer } from "../../src/termlist";
import type { DayMeta } from "../../src/types";
import { paged, pageQuery } from "../components/paged";
import { termTable } from "../components/termtable";
import { Chip, Help, Icon, plural } from "../components/ui";
import { DAYS } from "../lib/files";
import type { TermSort } from "../lib/model";
import { kept, load, q, show, title } from "../lib/site";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => [DAYS];

/** How many past scans the Marked tab looks back over. */
const LOOK_BACK = SHOWN.scans;

/** A user count as the store shows it, in full: 40,000, not 40k. */
const num = (n: number) => n.toLocaleString("en-US");
const TODAY_HIT = TODAY.hitUsers;
const pct = (k: number, n: number) => (n ? (Math.round((k / n) * 1000) / 10).toFixed(1) : "0.0");
const ago = (d: number | null) => (d === null ? "" : `${num(d)} ${plural(d, "day")}`);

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
  const saved = kept.get("platform") ?? "", of = (h: string) => load<TodayAnswer | null>(`/api/today${h ? `?host=${q(h)}` : ""}`);
  const [days, t] = await Promise.all([load<Record<string, DayMeta>>(DAYS), of(saved).catch(() => null)]);
  const ds = Object.keys(days).sort().reverse().slice(0, LOOK_BACK);
  if (!ds.length || !t) return show(<h1>Today in the store</h1>, <p class="meta">No finished scan yet.</p>);
  const meta = days[ds[0]];

  // the platform the visitor builds for, kept between visits; one that is no longer listed counts as none
  const host = signal(t.platforms.some((p) => p.key === saved) ? saved : "");
  effect(() => kept.set("platform", host.value));
  // the first extensions of two of the lists, for the platform: another one is asked for, and the old ones stay until it is here
  const lists = signal<TodayAnswer>(t);
  let asked = 0;
  effect(() => {
    const h = host.value, mine = ++asked;
    if (untrack(() => lists.value.host) !== h) void of(h).then((a) => { if (a && mine === asked) lists.value = a; }, () => {});
  });
  const plat = computed(() => t.platforms.find((p) => p.key === host.value) ?? null);
  const base = pct(t.hit, t.n90);

  // ---- one view at a time: the lists are tabs, the last one opened is kept
  type View = "rising" | "marked" | "terms" | "open" | "platforms";
  const VIEWS: View[] = ["rising", "marked", "terms", "open", "platforms"];
  const want = new URLSearchParams(location.search).get("view") ?? kept.get("homeview") ?? "";
  const view = signal<View>((VIEWS as string[]).includes(want) ? (want as View) : "rising");
  effect(() => kept.set("homeview", view.value));

  // ---- Marked: every term a recent scan called Build now or Watch, the newest call of each, with the day it was made. New terms: the
  // latest scan's terms by early score. The Worker gives a page of either (src/termlist.ts marksPage), and how many both have
  const sort = signal<TermSort>({ key: "score", dir: -1 });
  const marksSort = signal<TermSort>({ key: "verdict", dir: -1 });
  const query = () => {
    const p = new URLSearchParams(), v = view.value;
    if (host.value) p.set("host", host.value);
    if (v === "marked" || v === "terms") {
      const s = v === "marked" ? marksSort.value : sort.value;
      p.set("list", v); p.set("sort", s.key); p.set("dir", s.dir > 0 ? "asc" : "desc");
    }
    return p.toString();
  };
  const none: MarksAnswer & { of: string } = { marked: 0, terms: 0, rows: [], page: 0, of: "" };
  // which list the rows are of, and for which platform: until the next answer is in, the old list is not shown as the new one
  const read = async (s: string) => ({ ...(await load<MarksAnswer>(`/api/marks?${s}`)), of: new URLSearchParams(s).get("list") ?? "" });
  const terms = paged({ first: await read(pageQuery(query())).catch(() => none), query, ask: read });
  const Marked = () => {
    const a = terms.answer.value;
    if (a.of !== "marked") return <p class="meta">Loading…</p>;
    if (!a.rows.length) return <p class="meta">{host.peek() ? `No marked term about ${plat.peek()?.label} in the last ${plural(LOOK_BACK, "scan")}` : `No marked term in the last ${LOOK_BACK} scans`}</p>;
    return termTable(a.rows, { total: a.marked, page: a.page, by: terms, sort: marksSort, call: true, extra: ["marked on", (x) => x.on ?? ""] });
  };
  const Ranked = () => {
    const a = terms.answer.value;
    if (a.of !== "terms") return <p class="meta">Loading…</p>;
    if (!a.rows.length) return <p class="meta">{host.peek() ? `No term about ${plat.peek()?.label} in the latest scan` : "No term in the latest scan"}</p>;
    return termTable(a.rows, { total: a.terms, page: a.page, by: terms, sort, call: true });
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

  // ---- the platform, as a small menu above the list: every platform, the most launches first
  const BY_LAUNCHES = [...t.platforms].sort((a, b) => b.n90 - a.n90);
  const PlatformMenu = () => (
    <select class="platsel" aria-label="Your platform" value={() => host.value} onChange={(e) => (host.value = (e.target as HTMLSelectElement).value)}>
      <option value="">Any platform</option>
      {BY_LAUNCHES.map((p) => <option value={p.key} translate="no">{p.label}</option>)}
    </select>
  );

  const count: Record<View, () => number> = {
    rising: () => lists.value.counts.rising, marked: () => terms.answer.value.marked, terms: () => terms.answer.value.terms, open: () => lists.value.counts.open, platforms: () => t.platforms.length,
  };
  const NAMES: Record<View, string> = { rising: "Taking off", marked: "Marked", terms: "New terms", open: "Left open", platforms: "Platforms" };
  const Tab = ({ v }: { v: View }) => (
    <button type="button" role="tab" aria-pressed={() => String(view.value === v)} aria-selected={() => String(view.value === v)} onClick={() => (view.value = v)}>
      {NAMES[v]} <span class="meta">{() => num(count[v]())}</span>
    </button>
  );

  const Rising = () => {
    const { rising: rows } = lists.value;
    if (!rows.length) return <p class="meta">None in the last 90 days.</p>;
    return (
      <table class="rows">
        <thead><tr><th>Extension</th><th class="n">Users</th><th class="n">Live for</th><th class="n hide-s">A day</th><th class="hide-s">Who made it</th></tr></thead>
        <tbody>{rows.map((x) => (
          <tr><td><ItemName x={x} /></td><td class="n">{num(x.users)}</td><td class="n">{ago(x.age)}</td><td class="n hide-s meta">{x.age ? `+${num(Math.round(x.users / Math.max(1, x.age)))}` : ""}</td><td class="hide-s"><Maker x={x} /></td></tr>
        ))}</tbody>
      </table>
    );
  };
  const Open = () => {
    const { open: rows } = lists.value;
    if (!rows.length) return <p class="meta">None.</p>;
    return (
      <table class="rows">
        <thead><tr><th>Extension</th><th class="n">Users</th><th>Why</th></tr></thead>
        <tbody>{rows.map((x) => <tr><td><ItemName x={x} /></td><td class="n">{num(x.users)}</td><td><Why x={x} /></td></tr>)}</tbody>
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
    rising: () => [`/items?b=new&d=90&f.users=${TODAY_HIT}..`, "Extensions"],
    terms: () => [word() ? `/terms?q=${q(word())}` : "/terms", "All terms"],
  };

  show(
    <div class="hero">
      <h1>Today in the store<Help><p>Everything here is read off public Chrome Web Store pages. A platform is the site or app an extension is built for, found by its name: an extension called “Notifier for WhatsApp” counts for WhatsApp.</p><p><b>Taking off</b>: launched in the last 90 days and already at 1,000+ users. <b>Left open</b>: 10,000 to 1,000,000 users, and no update for a year or a rating under 3.5, or gone from the store today. User counts are rounded by the store.</p></Help></h1>
    </div>,
    <section class="home">
      <div class="seg hometabs" role="tablist" aria-label="View">{VIEWS.map((v) => <Tab v={v} />)}</div>
      {() => {
        // the lists are called here, not drawn as components: a component runs once, so what it reads (the platform)
        // would not redraw it; called inside this function, the platform is read here and a change redraws the list
        const v = view.value, more = MORE[v]?.();
        return (
          <div class="homeview">
            <p class="meta note"><PlatformMenu />{NOTE[v]()}{more ? <a class="more" href={more[0]}>{more[1]}</a> : null}</p>
            {v === "rising" ? Rising() : v === "marked" ? Marked() : v === "terms" ? Ranked() : v === "open" ? Open() : Platforms()}
          </div>
        );
      }}
    </section>,
  );
}
