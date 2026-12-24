/**
 * Following: the terms and extensions a visitor follows are kept in their browser (web/lib/follow.ts) and, once they log
 * in, with their account (follows.ts). The site answers for the list it is given. /api/follow?i= gives the followed extensions with
 * their recent readings (D1), and /follow.xml?t=&i= is an Atom feed of what changed for the list: a term's
 * call, entrants or leader on a scan day (index/terms.json), an extension's user count, name, summary, version,
 * permissions or publisher (D1), or its leaving the store. The list travels in the address, so a feed reader can poll it with nothing kept on the server.
 */
import { APP } from "./config";
import { toks } from "./check";
import { changeText, type ItemChange } from "./change";
import { missingTable, type Db } from "./items";
import type { TermIndex } from "./types";

/** At most this many terms and this many extensions in one list. */
export const FOLLOW_MAX = 50;
/** Days of changes the feed and the page look back. */
export const FOLLOW_DAYS = 30;

export const ITEM_ID = /^[a-p]{32}$/;

/** The list in an address: t=term,term and i=id,id. Unknown or broken parts are dropped. */
export function parseFollow(sp: URLSearchParams): { terms: string[]; ids: string[] } {
  const split = (k: string) => (sp.get(k) ?? "").split(",");
  const terms = [...new Set(split("t").map((t) => toks(t).join(" ")).filter((t) => t && t.length <= 80))].slice(0, FOLLOW_MAX);
  const ids = [...new Set(split("i").map((i) => i.trim()).filter((i) => ITEM_ID.test(i)))].slice(0, FOLLOW_MAX);
  return { terms, ids };
}

export interface FollowItem {
  id: string;
  name: string;
  users: number | null;
  rating: number | null;
  ratings: number | null;
  category: string | null;
  created: string | null;
  updated: string | null;
  read: string;
  /** the day it was found missing from the store, unless its page was read since */
  gone: string | null;
  /** user counts kept in the last FOLLOW_DAYS + 10 days and the one before them, oldest first */
  readings: { day: string; users: number }[];
  /** what changed on its page in the last FOLLOW_DAYS + 10 days, oldest first */
  changes: ItemChange[];
}

const all = async <T>(db: Db, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;

/** The followed extensions the scan has read, in the order asked. */
export async function followItems(db: Db, ids: string[], today = new Date().toISOString().slice(0, 10)): Promise<FollowItem[]> {
  if (!ids.length) return [];
  const qs = ids.map((_, i) => `?${i + 1}`).join(",");
  const since = new Date(Date.parse(today) - (FOLLOW_DAYS + 10) * 864e5).toISOString().slice(0, 10);
  const [items, users, gone, changes] = await Promise.all([
    all<Omit<FollowItem, "gone" | "readings" | "changes">>(db, `SELECT id, name, users, rating, ratings, category, created, updated, read FROM items WHERE id IN (${qs})`, ...ids),
    // the readings since `since`, and the last one before it so the first change has something to start from
    all<{ id: string; day: string; users: number }>(db,
      `SELECT id, day, users FROM users u WHERE id IN (${qs}) AND (day >= ?${ids.length + 1}
         OR day = (SELECT max(day) FROM users b WHERE b.id = u.id AND b.day < ?${ids.length + 1})) ORDER BY id, day`, ...ids, since),
    all<{ id: string; day: string }>(db, `SELECT id, max(day) AS day FROM items_gone WHERE id IN (${qs}) GROUP BY id`, ...ids),
    all<ItemChange & { id: string }>(db, `SELECT id, day, kind, before, after FROM changes WHERE id IN (${qs}) AND day >= ?${ids.length + 1} ORDER BY day, kind`, ...ids, since)
      .catch((e) => { if (missingTable(e)) return []; throw e; }),
  ]);
  const by = new Map(items.map((x) => [x.id, x]));
  const left = new Map(gone.map((g) => [g.id, g.day]));
  const out: FollowItem[] = [];
  for (const id of ids) {
    const x = by.get(id);
    if (!x) continue;
    const g = left.get(id) ?? null;
    out.push({ ...x, gone: g && g >= x.read ? g : null, readings: users.filter((u) => u.id === id).map((u) => ({ day: u.day, users: u.users })),
      changes: changes.filter((c) => c.id === id).map(({ id: _, ...c }) => c) });
  }
  return out;
}

export interface FollowEntry {
  day: string;
  kind: "term" | "item";
  /** the term, or the extension's id */
  key: string;
  title: string;
  text: string;
  /** the site path it is about */
  path: string;
}

export const CALL: Record<string, string> = { G: "Build now", W: "Watch", S: "Skip" };
const n = (v: number) => v.toLocaleString("en-US");
const signed = (v: number) => (v >= 0 ? "+" : "−") + n(Math.abs(v));

/** A term's days in the index, however it is spelled there: "gpt 6.1" is "gpt-6.1". */
export function termDays(idx: TermIndex, term: string): TermIndex[string] {
  if (Object.hasOwn(idx, term)) return idx[term];
  const key = toks(term).join(" "), same = Object.keys(idx).find((t) => toks(t).join(" ") === key);
  return same === undefined ? {} : idx[same];
}

/**
 * What changed for each followed term on each scan day of the last `keep` days (index/terms.json: per day
 * entrants, their users, the leader's users, 10,000+ ones, the call and the score). The first day a term was
 * checked is an entry too; a day that changed nothing is not.
 */
export function termEntries(idx: TermIndex, terms: string[], today: string, keep = FOLLOW_DAYS): FollowEntry[] {
  const from = new Date(Date.parse(today) - keep * 864e5).toISOString().slice(0, 10);
  const out: FollowEntry[] = [];
  for (const term of terms) {
    const at = termDays(idx, term), days = Object.keys(at).sort();
    days.forEach((day, i) => {
      if (day < from) return;
      const [ents, , lead, , call] = at[day];
      const was = i ? at[days[i - 1]] : null;
      const path = `/term?t=${encodeURIComponent(term)}`;
      if (!was) {
        out.push({ day, kind: "term", key: term, path, title: `${term}: first checked, ${CALL[call] ?? call}`,
          text: `${n(ents)} new extension${ents === 1 ? "" : "s"}, the biggest at ${n(lead)} users.` });
        return;
      }
      const parts: string[] = [];
      if (was[4] !== call) parts.push(`${CALL[was[4]] ?? was[4]} to ${CALL[call] ?? call}`);
      if (was[0] !== ents) parts.push(`new extensions ${n(was[0])} to ${n(ents)}`);
      if (was[2] !== lead) parts.push(`biggest ${n(was[2])} to ${n(lead)} users`);
      if (parts.length) out.push({ day, kind: "term", key: term, path, title: `${term}: ${parts.join(", ")}`,
        text: `Now ${CALL[call] ?? call}, ${n(ents)} new extension${ents === 1 ? "" : "s"}, the biggest at ${n(lead)} users.` });
    });
  }
  return out;
}

/** The title of a change after the extension's name, and what the line under it says. */
const CHANGED: Record<ItemChange["kind"], (c: ItemChange) => [title: string, text: string]> = {
  name: (c) => ["renamed", `Before: “${c.before}”`],
  summary: (c) => ["new summary", `“${c.after}”`],
  version: (c) => [`version ${c.before} to ${c.after}`, ""],
  perms: (c) => ["permissions changed", changeText("perms", c.before, c.after)],
  hosts: (c) => ["sites changed", changeText("hosts", c.before, c.after)],
  publisher: (c) => ["new publisher name", changeText("publisher", c.before, c.after)],
};

/** Each change of a followed extension's user count and page in the last `keep` days, and its leaving the store. */
export function itemEntries(items: FollowItem[], today: string, keep = FOLLOW_DAYS): FollowEntry[] {
  const from = new Date(Date.parse(today) - keep * 864e5).toISOString().slice(0, 10);
  const out: FollowEntry[] = [];
  for (const x of items) {
    const path = `/item?id=${x.id}`;
    x.readings.forEach((r, i) => {
      const was = x.readings[i - 1];
      if (r.day < from || !was || was.users === r.users) return;
      out.push({ day: r.day, kind: "item", key: x.id, path, title: `${x.name}: ${signed(r.users - was.users)} users`,
        text: `${n(was.users)} on ${was.day} to ${n(r.users)} on ${r.day}.` });
    });
    for (const c of x.changes) {
      if (c.day < from || !Object.hasOwn(CHANGED, c.kind)) continue;
      const [what, text] = CHANGED[c.kind](c);
      out.push({ day: c.day, kind: "item", key: x.id, path, title: `${c.kind === "name" ? c.after : x.name}: ${what}`, text });
    }
    if (x.gone && x.gone >= from) out.push({ day: x.gone, kind: "item", key: x.id, path, title: `${x.name}: left the store`, text: `Missing from the store's list since ${x.gone}.` });
  }
  return out;
}

/** Newest day first; on one day, terms before extensions. */
export const sortEntries = (e: FollowEntry[]) =>
  [...e].sort((a, b) => b.day.localeCompare(a.day) || a.kind.localeCompare(b.kind) || a.key.localeCompare(b.key));

const x = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The Atom feed of a list. `self` is the feed's own address. */
export function followAtom(entries: FollowEntry[], origin: string, self: string): string {
  const at = (day: string) => `${day}T08:00:00+09:00`;
  const items = entries.map((e) => `<entry><id>tag:nichedawn,${e.day}:follow:${x(e.kind)}:${x(e.key)}:${x(e.title)}</id><title>${x(e.title)}</title>
<updated>${at(e.day)}</updated><link href="${x(origin + APP + e.path)}"/><summary>${x(e.text)}</summary></entry>`);
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom"><title>Nichedawn: what I follow</title><id>${x(self)}</id>
<link rel="self" href="${x(self)}"/><link href="${x(origin + APP)}/following"/><author><name>Nichedawn</name></author>
<updated>${entries.length ? at(entries[0].day) : "1970-01-01T00:00:00Z"}</updated>
${items.join("\n")}
</feed>
`;
}
