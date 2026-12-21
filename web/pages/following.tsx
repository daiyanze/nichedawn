/** /following: the terms and extensions this visitor follows, what changed for them, and the feed of it. No account: the list is kept in this browser. */
import type { TermIndex } from "../../src/types";
import { itemEntries, sortEntries, termEntries, type FollowEntry, type FollowItem } from "../../src/follow";
import { Html, toast } from "../../lean";
import { ic } from "../components/icons";
import { Help, Icon, VerdictChip } from "../components/ui";
import { feedUrl, followed, followQuery, toggleFollow, type Followed } from "../lib/follow";
import { TERMS, DAYS } from "../lib/files";
import { fmt, load, q, request, show, title } from "../lib/site";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => [TERMS, DAYS];

const VERDICT: Record<string, string> = { G: "GO", W: "WATCH", S: "SKIP" };
const signed = (v: number) => (v > 0 ? "+" : v < 0 ? "−" : "") + fmt(Math.abs(v));

export default async function followingPage() {
  title("Following");
  const f = followed();
  const [idx, days, got] = await Promise.all([
    f.t.length ? load<TermIndex>(TERMS).catch(() => ({} as TermIndex)) : Promise.resolve({} as TermIndex),
    load<Record<string, unknown>>(DAYS).catch(() => ({} as Record<string, unknown>)),
    f.i.length ? request(`/api/follow?i=${f.i.join(",")}`).then((r) => (r.ok ? r.json() as Promise<{ items: FollowItem[] }> : { items: [] })).catch(() => ({ items: [] as FollowItem[] })) : Promise.resolve({ items: [] as FollowItem[] }),
  ]);
  const today = Object.keys(days).sort().pop() ?? new Date().toISOString().slice(0, 10);
  const items = got.items;
  const unfollow = (kind: keyof Followed, key: string) => (e: MouseEvent) => {
    toggleFollow(kind, key);
    (e.currentTarget as HTMLElement).closest("tr")?.remove();
    toast("No longer following");
  };
  const Stop = ({ kind, k }: { kind: keyof Followed; k: string }) => <button type="button" class="linkbtn" title="Stop following" onClick={unfollow(kind, k)}>Unfollow</button>;

  const addBox = <input type="search" placeholder="Follow a term, e.g. chatgpt dots" aria-label="A term to follow" /> as HTMLInputElement;
  const add = (e: Event) => {
    e.preventDefault();
    const t = (addBox.value.toLowerCase().match(/[a-z0-9.]+/g) ?? []).join(" ");
    if (!t) return;
    if (!followed().t.includes(t) && !toggleFollow("t", t)) return void toast("You follow 50 already. Stop following one first.");
    location.reload();
  };
  const head = (
    <div class="phead">
      <div>
        <h1>Following<Help>The terms and extensions you follow, kept in this browser only: no account, nothing stored on the site. Follow one with the Follow button on its page. The feed below gives the same changes to a feed reader; its address holds your list, so it keeps working in any reader.</Help></h1>
      </div>
      <form class="right" onSubmit={add}>{addBox}<button type="submit" class="btn">Follow</button></form>
    </div>
  );
  if (!f.t.length && !f.i.length) {
    return show(head, <div class="card"><p>You follow nothing yet.</p><p class="meta">Open a term or an extension and press <b>Follow</b>, or type a term above. Its changes then show here: a new call, more entrants, a leader that grows, an extension that gains users or leaves the store.</p></div>);
  }

  const feed = feedUrl();
  const copy = async () => { try { await navigator.clipboard.writeText(feed); toast("Feed address copied"); } catch { toast("Could not copy"); } };
  const changes = sortEntries([...termEntries(idx, f.t, today), ...itemEntries(items, today)]).slice(0, 60);

  const termRows = f.t.map((t) => {
    const ds = Object.keys(idx[t] ?? {}).sort();
    const last = ds.length ? idx[t][ds[ds.length - 1]] : null, prev = ds.length > 1 ? idx[t][ds[ds.length - 2]] : null;
    return (
      <tr>
        <td><a class="t" href={`/term?t=${q(t)}`}>{t}</a></td>
        <td>{last ? <VerdictChip v={VERDICT[last[4]] ?? last[4]} /> : <span class="meta">not in the daily scan</span>}</td>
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
      <tr>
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
    <div class="fbar">
      <span class="meta">{fmt(f.t.length)} terms, {fmt(f.i.length)} extensions</span>
      <button type="button" class="btn" onClick={copy}><Html html={ic("feed")} />Copy feed address</button>
      <a class="btn" href={`/follow.xml?${followQuery()}`}>Open the feed</a>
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
