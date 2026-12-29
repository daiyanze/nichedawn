/** /item?id=: one extension, with the user counts kept for it. Read from the Worker (src/items.ts). */
import { On } from "../components/on";
import { categoryName } from "../lib/names";
import { stopped } from "../lib/stopped";
import { COMPARE_MAX } from "../../src/compare";
import { Complaints } from "../components/complaints";
import { Iap, IAP_NOTE, iapWord } from "../components/iap";
import { FewFigure } from "../components/few";
import { FollowButton } from "../components/follow";
import { everyDays } from "../../src/refresh";
import { lateSays, oftenSays, planSays } from "../../src/reread";
import { reread } from "../lib/reread";
import { around, change, changeText } from "../../src/change";
import { ratingFall } from "../../src/signals";
import type { Change, ItemPage, TermSeen } from "../../src/items";
import { usersChart } from "../components/itemchart";
import { Html } from "../../lean";
import { Chip, Facts, Help, Icon, plural } from "../components/ui";
import { NotLoaded, underSummary } from "../components/summary";
import { storePage } from "../lib/links";
import { app, bindTips, fmt, q, show, summaryOf, title } from "../lib/site";
import { HitTable, ask, t } from "../components/extension";
import { compareHref, tray } from "../lib/tray";
import { permRows, siteAccess } from "../lib/perms";
import { hostIn } from "../../src/sitehost";

const asked = () => new URLSearchParams(location.search).get("id") ?? "";

/** One extension is read from the database first: the Worker's summary, or else its shape, stands in when that is slow. */
export const loading = () => summaryOf(asked()) ?? <div class="skel" role="status" aria-label="Loading…"><i></i><i></i><i></i><i></i><i></i></div>;


const DAY = 864e5;

const daysSince = (day: string, now: number) => Math.max(0, Math.floor((now - t(day)) / DAY));

/** "top 3%" for a place among n; under 1% says how far under. */
const top = (place: number, n: number) => {
  const p = (place / n) * 100;
  return p < 1 ? `top ${p < 0.1 ? "0.1" : p.toFixed(1)}%` : `top ${Math.ceil(p)}%`;
};

const OPENING: Record<string, string> = { stale: "Leader of an opening: not updated for a year", low_rating: "Leader of an opening: low rating", delisted: "Left the store: an opening" };

/** How the extension came up for a term, in a few words. */
const how = (t: TermSeen) => (t.role === "opening" ? OPENING[t.kind ?? ""] ?? "Leader of an opening" : t.role === "leader" ? "Leader" : `New entrant, #${t.rank}`);

const signed = (n: number, fmt: (n: number) => string) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${fmt(Math.abs(n))}`;

/** /item?id=: one extension. */
export default async function itemPage() {
  const id = asked(), first = summaryOf(id);
  if (!first) title("Extension");
  let p: ItemPage;
  try {
    p = await ask<ItemPage>(`/api/item?id=${q(id)}`);
  } catch (e) {
    if (first) return underSummary(first, <NotLoaded href={`/item?id=${q(id)}`} />);
    return show(
      <h1>Extension</h1>,
      <p class="err">{(e as Error).message}</p>,
      <p class="meta"><Facts>{[!stopped("search") && <a href="/items">Search extensions</a>, /^[a-p]{32}$/.test(id) && <a href={storePage(id)}>Store page</a>]}</Facts></p>,
    );
  }
  // an answer cached before a field was added (an hour at most) lacks it: those parts are then left out
  p = { ...p, terms: p.terms ?? [], changes: p.changes ?? [], ratings: p.ratings ?? [], related: p.related ?? [], details: p.details ?? null, similar: p.similar ?? [], keywords: p.keywords ?? [] };
  const x = p.item, now = Date.now(), h = p.history, d = p.details;
  const site = siteAccess(d?.hosts ?? []);
  const rated = change(p.ratings.map((r) => ({ day: r.day, users: r.ratings })), 30);
  title(x.name);
  const every = everyDays(x.created ? daysSince(x.created, now) : undefined, reread());
  const Tile = ({ v, l, href, title: tip, onClick }: { v: string; l: string; href?: string; title?: string; onClick?: (e: MouseEvent) => void }) => (href
    ? <a class="tile link" href={href} title={tip} onClick={onClick}><div class="v">{v}</div><div class="l">{l}</div></a>
    : <div class="tile"><div class="v">{v}</div><div class="l">{l}</div></div>);
  const to = (part: string) => (e: MouseEvent) => { e.preventDefault(); document.getElementById(part)?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const reviewed = !!x.ratings && !p.gone;
  const listAt = (rank: number, cat?: string | null) => `/items?${cat ? `f.category=${q(cat)}&` : ""}at=${x.id}&rank=${rank}`;
  const Delta = ({ ch, label }: { ch: Change | null; label: string }) => (ch ? <Tile v={signed(ch.gain, fmt)} l={`${label} (${ch.from.day} to ${ch.to.day})`} /> : null);
  const users = h.length < 2 ? (
    <div class="card">
      <p class="meta">
        {h.length ? `One reading so far: ${fmt(h[0].users)} users on ${h[0].day}.` : "The store shows no user count for this extension yet."} <span>{oftenSays(reread(), every)}</span>
      </p>
    </div>
  ) : (
    <div class="card">
      <Html html={usersChart(h, fmt, Math.max(320, Math.min(1160, app.clientWidth - 32)))} />
      <details>
        <summary>Readings</summary>
        <table>
          <tbody>
            <tr><th>day</th><th class="n">users</th><th class="n">change</th></tr>
            {[...h].reverse().map((r, i, a) => (
              <tr><td class="mono">{r.day}</td><td class="n">{r.users.toLocaleString("en-US")}</td><td class="n">{a[i + 1] ? signed(r.users - a[i + 1].users, fmt) : ""}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
  show(
    <div class="phead">
      <div>
        <h1>
          <Icon id={x.id} px={32} /><span translate="no">{x.name}</span> {p.gone ? <Chip cls="s-suspected-spam" label="Left the store" /> : ""}
          <Help>Read off the extension's store page on {x.read}. <span>{planSays(reread())}</span> A user count is kept only when it changed, so the line below has a point per change it saw, not per day.</Help>
        </h1>
      </div>
      <div class="right">
        <On f="following"><FollowButton kind="i" id={x.id} /></On>
        {/* with the ones ticked before, while there is room */}
        <On f="compare"><a class="btn" href={() => compareHref([...tray.value.map((y) => y.id).filter((y) => y !== x.id).slice(0, COMPARE_MAX - 1), x.id])}>Compare</a></On>
        {p.gone ? "" : <a class="btn" href={storePage(x.id)}>Store page</a>}
        {x.site ? <a class="btn" href={`https://${x.site}`} translate="no">{x.site}</a> : ""}
        {!stopped("search") && <a class="btn" href={`/items?q=${q(x.name.split(/\s+/).slice(0, 2).join(" "))}`}>Similar names</a>}
      </div>
    </div>,
    <p class="sub"><Facts>{[x.summary && <span translate="no">{x.summary}</span>, x.category && categoryName(x.category)]}</Facts></p>,
    <div class="tiles">
      <Tile v={p.latest ? p.latest.users.toLocaleString("en-US") : "–"} l={p.latest ? `users on ${p.latest.day}` : "no user count shown"} href={p.latest ? "#users" : undefined} title="See the users over time" onClick={to("users")} />
      <Delta ch={p.week} label="in a week" />
      <Delta ch={p.month} label="in a month" />
      <Tile v={x.rating && x.ratings ? x.rating.toFixed(1) : "–"} l={x.ratings ? `rating from ${fmt(x.ratings)}` : "no ratings"} href={reviewed ? "#complaints" : undefined} title="See what people complain about" onClick={to("complaints")} />
      {rated && rated.gain > 0 ? <Tile v={`+${fmt(rated.gain)}`} l={`ratings in a month (${rated.from.day} to ${rated.to.day})`} /> : null}
      {p.rank?.cat && p.rank.catOf ? <Tile v={`#${fmt(p.rank.cat)}`} l={`in its category, of ${fmt(p.rank.catOf)}`} href={listAt(p.rank.cat, x.category)} title="See the extensions around it in its category" /> : null}
      {p.rank ? <Tile v={`#${fmt(p.rank.store)}`} l={`in the store, ${top(p.rank.store, p.rank.storeOf)}`} href={listAt(p.rank.store)} title="See the extensions around it in the store" /> : null}
    </div>,
    !p.gone && <FewFigure f={p.few} read={x.read} />,
    p.gone && <p class="meta">Missing from the store's list since {p.gone}.</p>,
    <h2 id="users">Users</h2>,
    users,
    !p.gone && <Complaints id={x.id} name={x.name} rated={reviewed} fall={ratingFall(p.ratings, new Date(now).toISOString().slice(0, 10))} />,
    <h2>Details</h2>,
    <div class="card">
      <table class="kv">
        <tbody>
          {x.publisher ? (
            <tr><th>Publisher</th><td>
              {d?.pubName ? <><span translate="no">{d.pubName}</span>{"  "}</> : ""}
              <a href={`/dev?id=${q(x.publisher)}`}>{p.publisher && p.publisher.items > 1 ? `${fmt(p.publisher.items)} extensions` : "Only this extension"}</a>
              {p.publisher && p.publisher.items > 1 ? <span class="meta">{` ${fmt(p.publisher.users)} users in all`}{p.publisher.first ? `, the first launched on ${p.publisher.first}` : ""}</span> : ""}
            </td></tr>
          ) : null}
          {x.category ? <tr><th>Category</th><td>{categoryName(x.category)}</td></tr> : null}
          {x.created ? <tr><th>Launched</th><td><span class="mono">{x.created}</span> <span class="meta">{`${fmt(daysSince(x.created, now))} d ago`}</span></td></tr> : null}
          {x.updated ? <tr><th>Last updated</th><td><span class="mono">{x.updated}</span> <span class="meta">{`${fmt(daysSince(x.updated, now))} d ago`}</span></td></tr> : null}
          {p.found ? <tr><th>Spotted as new</th><td class="mono">{p.found}</td></tr> : null}
          {d?.version ? <tr><th>Version</th><td><span class="mono" translate="no">{d.version}</span>{d.minChrome ? <span class="meta">{` needs Chrome ${d.minChrome} or later`}</span> : ""}</td></tr> : null}
          {d?.mv ? <tr><th>Manifest</th><td>{`Manifest V${d.mv}`}</td></tr> : null}
          {d?.size ? <tr><th>Size</th><td class="mono">{d.size}</td></tr> : null}
          {d?.langs ? <tr><th>Languages</th><td>{fmt(d.langs)}</td></tr> : null}
          <tr><th>In-app purchases</th><td><Iap v={iapWord(p.iap)} /> <Help>{IAP_NOTE}</Help></td></tr>
          {d?.support || d?.privacy ? <tr><th>Links</th><td><Facts>{[d.support && <a href={d.support}>Support</a>, d.privacy && <a href={d.privacy}>Privacy policy</a>]}</Facts></td></tr> : null}
          <tr><th>Last read</th><td class="mono">{x.read}</td></tr>
          <tr><th>ID</th><td class="mono" translate="no">{x.id}</td></tr>
          {p.gone ? null : <tr><th>Store page</th><td><a href={storePage(x.id)} translate="no">{storePage(x.id)}</a></td></tr>}
          <tr><th>Is it yours?</th><td><Facts>{[!stopped("mine") && <a href={`/mine?add=${x.id}`}>Add to My extensions</a>, <a href={`/removal?id=${x.id}`}>Correct or remove this entry</a>]}</Facts></td></tr>
        </tbody>
      </table>
    </div>,
    d && <>
      <h2>Permissions</h2>
      <div class="card">
        <table class="kv">
          <tbody>
            <tr><th>Sites</th><td>{site.all ? <Chip cls="s-suspected-spam" label="Every site" /> : site.sites.length ? <><span>{`${fmt(site.sites.length)} ${plural(site.sites.length, "site")}`}</span> <span class="meta mono itemsites" translate="no">{site.sites.slice(0, 12).map((s) => { const h = hostIn(s); return h && !stopped("sites") ? <a href={`/sites?s=${q(h)}`} title={`Extensions made for ${h}`}>{s}</a> : <span>{s}</span>; })}{site.sites.length > 12 ? "…" : ""}</span></> : "None"}</td></tr>
            {permRows(d.perms).map((r) => <tr><th class="mono" translate="no">{r.name}</th><td>{r.wide ? <Chip cls="s-suspected-spam" label={r.text} /> : r.text}</td></tr>)}
            {d.optional.length ? <tr><th>May ask later</th><td class="mono" translate="no">{d.optional.join("  ")}</td></tr> : null}
          </tbody>
        </table>
      </div>
    </>,
    p.changes.length > 0 && <>
      <h2>Changes <Help>What differed between two readings of its store page, on the day the scan saw it. <span>{lateSays(reread())}</span> The user counts are the last ones read by then; they show what happened around a change, not that the change caused it.</Help></h2>
      <div class="card scroll">
        <table>
          <thead><tr><th>day</th><th>change</th><th class="n">users a week before</th><th class="n">that day</th><th class="n">a week after</th></tr></thead>
          <tbody>{p.changes.map((c, i, a) => {
            // the counts once for the changes of one day
            const users = a[i - 1]?.day === c.day ? [null, null, null] : around(h, c.day, p.latest && p.latest.day > x.read ? p.latest.day : x.read);
            return <tr><td class="mono nw">{c.day}</td><td>{changeText(c.kind, c.before, c.after)}</td>{users.map((n) => <td class="n">{n === null ? "" : n.toLocaleString("en-US")}</td>)}</tr>;
          })}</tbody>
        </table>
      </div>
    </>,
    p.terms.length > 0 && <>
      <h2>Seen under terms</h2>
      <div class="card scroll">
        <table>
          <thead><tr><th>term</th><th>seen as</th><th>last seen</th></tr></thead>
          <tbody>
            {p.terms.map((t) => <tr><td><a class="t" href={`/term?t=${q(t.term)}`} translate="no">{t.term}</a></td><td>{how(t)}</td><td class="mono nw">{t.day}</td></tr>)}
          </tbody>
        </table>
      </div>
    </>,
    p.keywords.length > 0 && <>
      <h2>Related keywords</h2>
      <div class="card scroll">
        <table>
          <thead><tr><th>term</th><th class="n">names with it</th><th class="n">launched in 90 days</th><th></th></tr></thead>
          <tbody>
            {p.keywords.map((k) => (
              <tr>
                <td><a class="t" href={k.checked ? `/term?t=${q(k.term)}` : `/check?t=${q(k.term)}`} translate="no">{k.term}</a></td>
                <td class="n">{fmt(k.names)}</td><td class="n">{fmt(k.recent)}</td>
                <td class="meta">{k.checked ? "Scanned" : "Check now"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>,
    p.related.length > 0 && <><h2>Related on the store</h2><HitTable hits={p.related} /></>,
    p.similar.length > 0 && <><h2 id="similar">Similar extensions</h2><HitTable hits={p.similar} /></>,
    p.siblings.length > 0 && <><h2>Same publisher</h2><HitTable hits={p.siblings} /></>,
  );
  bindTips(app);
  // from the extension's side panel, which lists the first few of them
  if (location.hash === "#similar") requestAnimationFrame(() => document.getElementById("similar")?.scrollIntoView());
}
