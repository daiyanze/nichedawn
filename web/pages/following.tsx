/** /following: the terms and extensions this visitor follows, what changed for them, and the feed of it. The list is kept in this browser, and with the account of who is logged in. */
import { On } from "../components/on";
import { stopped } from "../lib/stopped";
import type { TermIndex } from "../../src/types";
import { itemEntries, sortEntries, termDays, termEntries, type FollowEntry, type FollowItem } from "../../src/follow";
import { toast } from "../../lean";
import { CopyButton } from "../components/copy";
import { readOffers, TermBox, TermCards } from "../components/suggest";
import { Help, Icon, VerdictChip } from "../components/ui";
import { feedUrl, following, settled, toggleFollow, type Followed } from "../lib/follow";
import { me } from "../lib/me";
import { DAYS } from "../lib/files";
import { termOf } from "../lib/suggest";
import { feedKey, fmt, load, q, redraw, request, show, title } from "../lib/site";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => [DAYS];

/** With this many terms the page is their list alone; the box still offers others. */
const ENOUGH = 5;
const VERDICT: Record<string, string> = { G: "GO", W: "WATCH", S: "SKIP" };
const signed = (v: number) => (v > 0 ? "+" : v < 0 ? "−" : "") + fmt(Math.abs(v));

export default async function followingPage() {
  title("Following");
  // just logged in, or a term just added: the account's list first
  await settled();
  const f = following.peek(), mine = !!me.peek().user;
  const [idx, days, offers, got] = await Promise.all([
    f.t.length ? load<TermIndex>(`/api/readings?t=${f.t.map(q).join(",")}`).catch(() => ({} as TermIndex)) : Promise.resolve({} as TermIndex),
    load<Record<string, unknown>>(DAYS).catch(() => ({} as Record<string, unknown>)),
    readOffers().catch(() => []),
    f.i.length ? request(`/api/follow?i=${f.i.join(",")}`).then((r) => (r.ok ? r.json() as Promise<{ items: FollowItem[] }> : { items: [] })).catch(() => ({ items: [] as FollowItem[] })) : Promise.resolve({ items: [] as FollowItem[] }),
  ]);
  const today = Object.keys(days).sort().pop() ?? new Date().toISOString().slice(0, 10);
  const items = got.items;
  const unfollow = (kind: keyof Followed, key: string) => () => {
    toggleFollow(kind, key);
    toast("No longer following");
    // the last one of its table: the page without that table, or the one of who follows nothing
    if (!following.peek()[kind].length) redraw();
  };
  // a row goes with its term, and comes back when the account did not take the change
  const left = (kind: keyof Followed, key: string) => () => !following.value[kind].includes(key);
  const Stop = ({ kind, k }: { kind: keyof Followed; k: string }) => <button type="button" class="linkbtn" title="Stop following" onClick={unfollow(kind, k)}>Unfollow</button>;

  const add = async (typed: string, from: "box" | "card" = "box") => {
    if (!typed.trim()) return;
    const t = termOf(typed);
    if (!t) return void toast("Use letters and digits, two at least and six words at most");
    if (!following.peek().t.includes(t)) {
      if (!toggleFollow("t", t)) return void toast("You follow 50 already. Stop following one first.");
      toast("Following");
    }
    await redraw();
    // ready for the next one
    if (from === "box") document.querySelector<HTMLInputElement>(".tsugform input")?.focus({ preventScroll: true });
  };
  const head = (
    <div class="phead">
      <div>
        <h1>Following{mine
          ? <Help>The terms and extensions you follow, kept with your account: the same on every device where you log in. Follow one with the Follow button on its page. The daily scan checks the terms you follow, from the next scan on; one that no extension uses yet has no reading until the first appears.{stopped("feed") ? "" : " The feed below gives the same changes to a feed reader; its address holds the list as it is now, so copy it again when you change the list."}</Help>
          : <Help>The terms and extensions you follow, kept in this browser only: no account, nothing stored on the site. Follow one with the Follow button on its page.{stopped("feed") ? "" : " The feed below gives the same changes to a feed reader; its address holds your list, so it keeps working in any reader."}</Help>}</h1>
      </div>
      <TermBox offers={offers} onPick={add} />
    </div>
  );
  // above the lists, so that a star stays under the pointer while the lists below it grow
  const cards = f.t.length < ENOUGH ? <TermCards offers={offers} onPick={(t) => add(t, "card")} /> : null;
  if (!f.t.length && !f.i.length) {
    return show(head, cards, <div class="card"><p>You follow nothing yet.</p><p class="meta">Press the star of a term above, type a term, or open a term or an extension and press <b>Follow</b>. Its changes then show here: a new call, more entrants, a leader that grows, an extension that gains users or leaves the store.</p></div>);
  }

  const key = await feedKey(), feed = () => feedUrl(following.value, key);
  const changes = sortEntries([...termEntries(idx, f.t, today), ...itemEntries(items, today)]).slice(0, 60);

  const termRows = f.t.map((t) => {
    const at = termDays(idx, t), ds = Object.keys(at).sort();
    const last = ds.length ? at[ds[ds.length - 1]] : null, prev = ds.length > 1 ? at[ds[ds.length - 2]] : null;
    return (
      <tr hidden={left("t", t)}>
        <td><a class="t" href={`/term?t=${q(t)}`}>{t}</a></td>
        <td>{last ? <VerdictChip v={VERDICT[last[4]] ?? last[4]} /> : <span class="meta">{mine ? "no reading yet" : "not in the daily scan"}</span>}</td>
        <td class="n">{last ? fmt(last[0]) : ""}</td>
        <td class="n">{last ? fmt(last[2]) : ""}</td>
        <td class="n">{last && prev ? signed(last[2] - prev[2]) : ""}</td>
        <td class="mono">{ds[ds.length - 1] ?? ""}</td>
        <td><Stop kind="t" k={t} /></td>
      </tr>
    );
  });
  const by = new Map(items.map((x) => [x.id, x]));
  const itemRows = f.i.map((id) => {
    const x = by.get(id);
    const r = x?.readings ?? [], a = r[r.length - 1], b = r[r.length - 2];
    return (
      <tr hidden={left("i", id)}>
        <td>{x ? <a class="t" href={`/item?id=${id}`}><Icon id={id} px={16} /> <span translate="no">{x.name}</span></a> : <a class="t mono" href={`/item?id=${id}`}>{id}</a>}</td>
        <td class="n">{x?.users != null ? fmt(x.users) : ""}</td>
        <td class="n" title={a && b ? `${b.day} to ${a.day}` : undefined}>{a && b ? signed(a.users - b.users) : ""}</td>
        <td class="mono">{a?.day ?? ""}</td>
        <td class="n">{x?.rating ? x.rating.toFixed(1) : ""}</td>
        <td class="mono">{x?.updated ?? ""}</td>
        <td>{x?.gone ? <span class="meta">left the store {x.gone}</span> : ""}</td>
        <td><Stop kind="i" k={id} /></td>
      </tr>
    );
  });
  const Change = ({ e }: { e: FollowEntry }) => <li><span class="mono">{e.day}</span> <a href={e.path}>{e.title}</a> <span class="meta">{e.text}</span></li>;

  show(
    head,
    cards,
    <div class="fbar">
      <span class="meta">{() => `${fmt(following.value.t.length)} terms, ${fmt(following.value.i.length)} extensions`}</span>
      <On f="feed"><CopyButton text={feed} label="Copy feed address" said="Feed address copied" />
      <a class="btn" href={feed}>Open the feed</a></On>
      {mine && !me.peek().closed?.includes("weekly") && <On f="weekly"><a class="btn" href="/account#mails">Get it by mail once a week</a></On>}
    </div>,
    <h2>Changes in 30 days</h2>,
    changes.length ? <div class="card"><ul class="changes">{changes.map((e) => <Change e={e} />)}</ul></div> : <p class="meta">Nothing changed in 30 days.</p>,
    f.t.length ? <>
      <h2>Terms</h2>
      <div class="card scroll"><table>
        <thead><tr><th>term</th><th>call</th><th class="n">new extensions</th><th class="n">biggest</th><th class="n">since the scan before</th><th>last checked</th><th></th></tr></thead>
        <tbody>{termRows}</tbody>
      </table></div>
    </> : null,
    f.i.length ? <>
      <h2>Extensions</h2>
      <div class="card scroll"><table>
        <thead><tr><th>extension</th><th class="n">users</th><th class="n">last change</th><th>read on</th><th class="n">rating</th><th>updated</th><th></th><th></th></tr></thead>
        <tbody>{itemRows}</tbody>
      </table></div>
    </> : null,
  );
}
