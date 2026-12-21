/**
 * The home page (/): the store today, for someone who builds extensions. It starts from the platform they
 * build for (YouTube, WhatsApp, Shopify ...), because a term about a product they never use is no use to
 * them, and then answers four things about it from the whole store:
 *
 * - what moved on the latest scan, in one line;
 * - what is taking off: extensions launched in the last 90 days that already have 1,000+ users;
 * - which terms the scan calls worth building or watching (the call, the facts and the prompt);
 * - where new extensions take off at all: per platform, how many of the last 90 days' launches got there;
 * - old needs left open: big extensions not updated for a year, rated low, or just gone from the store.
 *
 * The platform is kept between visits. With none chosen, every part shows the whole store.
 */
import { computed, effect, signal, toast, type Child } from "../../lean";
import { prototypePrompt, type Brief } from "../../src/brief";
import type { TrackRecord } from "../../src/record";
import { PLATFORMS, type Move, type OpenItem, type Platform, type Today, type TodayItem } from "../../src/today";
import type { DayMeta } from "../../src/types";
import { copyWhenReady, loadBrief } from "../components/brief";
import { statusCls } from "../components/termchart";
import { Call, Chip, Facts, Help, Icon, plural } from "../components/ui";
import { DAYS, RECORD } from "../lib/files";
import { termsFromCsv, pickToday, type DayTerms, type Pick3 } from "../lib/model";
import { evidenceOfTerm, reading } from "../lib/reading";
import { go, kept, load, q, request, show, title } from "../lib/site";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => [DAYS, RECORD, "/data/today.json"];

/** How many past scans may fill the term picks when the newest has fewer good terms. */
const LOOK_BACK = 7;
/** Rows a list shows before "All". */
const ROWS = 8;

/** A user count as the store shows it, in full: 40,000, not 40k. */
const num = (n: number) => n.toLocaleString("en-US");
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

/** One section of the page: a heading, a count beside it, an optional link to the whole list. */
const Section = ({ name, sub, all, cls, children }: { name: string; sub?: Child; all?: string; cls?: string; children?: Child }) => (
  <section class={`card today ${cls ?? ""}`}>
    <div class="th"><h2>{name}</h2>{sub ? <span class="meta">{sub}</span> : null}{all ? <a class="more" href={all}>All</a> : null}</div>
    {children}
  </section>
);

export default async function homePage() {
  title("Nichedawn: the Chrome Web Store today", true);
  const [days, t, rec] = await Promise.all([
    load<Record<string, DayMeta>>(DAYS),
    load<Today | null>("/data/today.json").catch(() => null),
    load<TrackRecord | null>(RECORD).catch(() => null),
  ]);
  const ds = Object.keys(days).sort().reverse().slice(0, LOOK_BACK);
  if (!ds.length || !t) return show(<h1>Today in the store</h1>, <p class="meta">No finished scan yet.</p>);
  const meta = days[ds[0]];

  // the terms of the latest scans, for the picks; a missing day is skipped
  const loaded: DayTerms[] = (await Promise.all(ds.map(async (day) => {
    const r = await request(`/data/runs/${day}/judged.csv`).catch(() => null);
    return r?.ok ? { day, terms: termsFromCsv(await r.text()) } : null;
  }))).filter((d): d is DayTerms => !!d);
  const briefs = new Map(await Promise.all(loaded.map(async (d) =>
    [d.day, await load<Record<string, Brief>>(`/data/runs/${d.day}/briefs.json`).catch(() => ({} as Record<string, Brief>))] as const)));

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
  const readingOf = (p: Pick3) => {
    const r = reading(evidenceOfTerm(p, briefs.get(p.day)?.[p.term]));
    // a pick from an older scan is called by where it stands now: a window that has closed since is a skip
    if (!p.open && r.tone !== "skip") Object.assign(r, { call: "Skip", tone: "skip", why: "The early window has closed: later copies usually stay small." });
    return r;
  };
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
  const Picks = () => {
    const ps = picks.value;
    if (!ps.length) return <p class="meta">{host.value ? `No term about ${plat.value?.label} in the last scans.` : "Nothing new and open today."}</p>;
    const lead = ps[0], r = readingOf(lead), worth = lead.open && lead.verdict !== "SKIP";
    return (
      <>
        {worth ? (
          <div class="tlead">
            <div class="leadhead"><Call r={r} /><h3><a href={`/term?t=${q(lead.term)}`} translate="no">{lead.term}</a></h3></div>
            <p class="why">{r.why}</p>
            <div class="acts"><button type="button" class="primary" onClick={(e: MouseEvent) => copy(lead.term, e.currentTarget as HTMLButtonElement)}>Copy prompt</button><a class="btn" href={`/term?t=${q(lead.term)}`}>Brief</a></div>
          </div>
        ) : <p class="why">Nothing worth building today. The closest calls:</p>}
        <table class="rows"><tbody>
          {ps.slice(worth ? 1 : 0).map((p) => (
            <tr>
              <td><a href={`/term?t=${q(p.term)}`} translate="no">{p.term}</a></td>
              <td><Chip cls={statusCls(p.status)} label={p.status} /></td>
              <td class="n meta">{p.leaderUsers ? `leader ${num(p.leaderUsers)}` : ""}</td>
            </tr>
          ))}
        </tbody></table>
      </>
    );
  };

  // ---- the line on top: what the scan saw, then the one sentence that matters most today
  const best = t.platforms.filter((p) => p.hit > 0)[0];
  const Lede = () => {
    const p = plat.value;
    if (p) {
      const r = pct(p.hit, p.n90), cmp = Number(r) > Number(base) * 1.2 ? "above" : Number(r) < Number(base) * 0.8 ? "below" : "about";
      return <p class="lede">{p.hit ? `${p.label}: ${num(p.hit)} of ${num(p.n90)} extensions launched in the last 90 days have 1,000+ users (${r}%), ${cmp} the store’s ${base}%.` : `${p.label}: none of ${num(p.n90)} extensions launched in the last 90 days has 1,000 users yet.`}</p>;
    }
    const lead = picks.value[0], worth = lead && lead.open && lead.verdict !== "SKIP";
    const up = t.up[0];
    return (
      <p class="lede">
        <span>{worth ? `${lead.verdict === "GO" ? "Build now" : "Worth watching"}: ${lead.term}.` : "No new term worth building today."}</span>{" "}
        {up ? <span>{`${up.name} went from ${num(up.from)} to ${num(up.to)} users since its last reading.`}</span> : null}{" "}
        {best ? <span>{`New extensions take off most on ${best.label}: ${pct(best.hit, best.n90)}% reach 1,000 users, against ${base}% in the whole store.`}</span> : null}
      </p>
    );
  };

  // ---- what moved since the reading before, in one line
  const MoveList = ({ ms, sign }: { ms: Move[]; sign: string }) => <>{ms.slice(0, 3).map((m) => <span class="mv"><a href={`/item?id=${q(m.id)}`} translate="no">{m.name}</a> <span class={`mono ${sign}`}>{num(m.from)} to {num(m.to)}</span></span>)}</>;
  const Moves = () => {
    const up = on(t.up), down = on(t.down);
    if (!up.length && !down.length) return null;
    return (
      <div class="moved">
        <span class="lab">Moved</span>
        {up.length ? <MoveList ms={up} sign="up" /> : null}
        {down.length ? <MoveList ms={down} sign="down" /> : null}
        <a class="more" href="/store">Store activity</a>
      </div>
    );
  };

  // ---- where new extensions take off: a row per platform, the chosen one lit
  const top = Math.max(...t.platforms.map((p) => p.hit / p.n90), 1e-9);
  const PlatformRow = ({ p }: { p: Platform }) => (
    <tr class={() => ({ pickrow: true, on: host.value === p.key })} onClick={() => (host.value = host.value === p.key ? "" : p.key)} tabindex="0"
      onKeyDown={(e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); host.value = host.value === p.key ? "" : p.key; } }}>
      <td>{p.label}</td>
      <td class="n">{num(p.n90)}</td>
      <td class="n">{num(p.hit)}</td>
      <td class="rate"><span class="rbar"><i style={`width:${p.hit ? Math.max(4, (p.hit / p.n90 / top) * 100) : 0}%`}></i></span><span class={{ n: true, meta: !p.hit }}>{pct(p.hit, p.n90)}%</span></td>
    </tr>
  );

  const PILLS = [...t.platforms].sort((a, b) => b.n90 - a.n90).slice(0, 10);
  const Pill = ({ k, label }: { k: string; label: string }) => (
    <button type="button" class="pill" aria-pressed={() => String(host.value === k)} onClick={() => (host.value = k)}>{label}</button>
  );

  const due7 = rec ? [...rec.checkpoints.GO, ...rec.checkpoints.WATCH].filter((c) => c.days === 7) : [];
  const read7 = due7.reduce((a, c) => a + c.measured, 0), k1 = due7.reduce((a, c) => a + c.k1, 0);
  const first7 = rec ? new Date(Date.parse(rec.from) + 7 * 864e5).toISOString().slice(0, 10) : "";

  show(
    <div class="hero">
      <h1>Today in the store<Help><p>Everything here is read off public Chrome Web Store pages. A platform is the site or app an extension is built for, found by its name: an extension called “Notifier for WhatsApp” counts for WhatsApp.</p><p><b>Taking off</b>: launched in the last 90 days and already at 1,000+ users. <b>Left open</b>: 10,000 to 1,000,000 users, and no update for a year or a rating under 3.5, or gone from the store today. User counts are rounded by the store.</p></Help></h1>
      <Facts>{[`Scan of ${t.day}`, meta ? `${num(meta.new)} new` : "", meta ? `${num(meta.gone)} left` : "", `${num(t.compared)} read again`]}</Facts>
    </div>,
    () => <Lede />,
    <div class="fbar prefs" role="group" aria-label="Your platform">
      <span class="lab">I build for</span>
      <Pill k="" label="Any" />
      {PILLS.map((p) => <Pill k={p.key} label={p.label} />)}
      {() => (host.value && !PILLS.some((p) => p.key === host.value) ? <Pill k={host.value} label={plat.value?.label ?? host.value} /> : null)}
    </div>,
    () => <Moves />,
    <div class="todaygrid">
      <div class="stack">
      {() => {
        const rows = on(t.rising);
        return (
          <Section name="Taking off" cls="rise" sub={host.value ? `${num(plat.value?.hit ?? 0)} on ${plat.value?.label} in 90 days` : `${num(t.hit)} of ${num(t.n90)} launched in 90 days`} all="/store">
            {rows.length ? (
              <table class="rows">
                <thead><tr><th>Extension</th><th class="n">Users</th><th class="n">Live for</th><th class="n hide-s">A day</th><th class="hide-s">Who made it</th></tr></thead>
                <tbody>{rows.slice(0, ROWS + 2).map((x) => (
                  <tr><td><ItemName x={x} /></td><td class="n">{num(x.users)}</td><td class="n">{ago(x.age)}</td><td class="n hide-s meta">{x.age ? `+${num(Math.round(x.users / Math.max(1, x.age)))}` : ""}</td><td class="hide-s"><Maker x={x} /></td></tr>
                ))}</tbody>
              </table>
            ) : <p class="meta">None in the last 90 days.</p>}
          </Section>
        );
      }}
      {() => {
        const rows = on(t.open);
        return (
          <Section name="Left open" sub={host.value ? `${num(plat.value?.open ?? 0)} on ${plat.value?.label}` : "Proven needs that nobody looks after"}>
            {rows.length ? (
              <table class="rows">
                <thead><tr><th>Extension</th><th class="n">Users</th><th>Why</th></tr></thead>
                <tbody>{rows.slice(0, ROWS).map((x) => <tr><td><ItemName x={x} /></td><td class="n">{num(x.users)}</td><td><Why x={x} /></td></tr>)}</tbody>
              </table>
            ) : <p class="meta">None.</p>}
          </Section>
        );
      }}
      </div>
      <div class="stack">
        <Section name="New terms" sub={meta ? `${num(meta.checked)} checked` : undefined} all="/terms">{() => <Picks />}</Section>
        <Section name="Where new extensions take off" sub={`1,000+ users within 90 days, ${base}% in the whole store`}>
          <table class="rows plat">
            <thead><tr><th>Platform</th><th class="n">Launches</th><th class="n">1,000+</th><th>Rate</th></tr></thead>
            <tbody>{t.platforms.map((p) => <PlatformRow p={p} />)}</tbody>
          </table>
        </Section>
      </div>
    </div>,
    rec ? (
      <a class="scored" href="/record"><span class="lab">Scored in public</span><b class="mono">{num(rec.flagged)}</b><span>{rec.flagged === 1 ? "call" : "calls"} since {rec.from}</span>
        {read7 ? <><b class="mono">{num(k1)} of {num(read7)}</b><span>at 1,000+ users a week later</span></> : <span class="meta">first results {first7}</span>}<span class="go">Track record</span></a>
    ) : null,
    <div class="fbar">
      <form class="acts grow" onSubmit={(e: SubmitEvent) => { e.preventDefault(); const v = ((e.currentTarget as HTMLFormElement).elements.namedItem("q") as HTMLInputElement).value.trim(); if (v) go(`/check?t=${q(v)}`); }}>
        <input type="search" name="q" placeholder="Check an idea" aria-label="A term to check" required /><button type="submit">Check</button>
      </form>
      <span class="right"><a class="btn" href="/terms">All terms</a><a class="btn" href="/week">This week</a></span>
    </div>,
  );
}
