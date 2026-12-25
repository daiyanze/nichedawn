/**
 * New extensions that look like one somebody has on My extensions: a close name and a close description, launched after theirs, by
 * another publisher. It says what is alike and never that it is a copy; whoever knows theirs decides, and marks the ones that are none.
 *
 * The new ones come from files the build writes (names/late-*.json), read once for everybody asked about, so a view or a mail walks nothing in
 * D1 but the extensions on the lists. A description is known the day after an extension is first seen, so that is when it can turn up here.
 *
 * Many names are made of the same few words ("Video Downloader"), and a new one with them says little. How many names in the store have a
 * word is noted in the files: where every shared word is common, the descriptions have to be more alike. What counts is set on
 * /app/admin/alike (alikeset.ts).
 */
import { alikeSetOf } from "./alikeset";
import type { Caller } from "./account";
import type { AccountsDb, AuthEnv } from "./auth";
import { ALIKE, LIST } from "./config";
import type { Read } from "./digest";
import { missingTable, type Db } from "./items";
import type { AlikeHit, AlikePage, AlikeSet } from "./me";
import { apart, take, type Named } from "./naming";
import type { Item } from "./types";

const DAY = 86400_000;
const all = async <T>(db: Db | AccountsDb, sql: string, ...v: unknown[]) => (await (db as Db).prepare(sql).bind(...v).all<T>()).results;
const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);

// ---------------------------------------------------------------- how alike two descriptions are

/** Words that say nothing about what an extension does. */
const COMMON = new Set("the a an and or for to of in on at by with your you from is it this that as be are can will all any our we i not no into via more has have its my".split(" "));
const words = (s: string) => new Set(take(s).words.filter((w) => !COMMON.has(w)));
/** In percent: the words both have, against all the words of the two. */
function share(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return Math.round((200 * n) / (a.size + b.size));
}
export const alikeness = (a: string, b: string) => share(words(a), words(b));

// ---------------------------------------------------------------- the files

/** One new extension. names: for each word of its name (naming.ts, take), how many names in the store have it. */
export type Late = [id: string, created: string, users: number | null, publisher: string | null, name: string, summary: string, names: number[]];

/** What the build writes: the ones launched in the last ALIKE.top.days days before `day`, in ALIKE.shards parts. */
export function lateFiles(store: Iterable<Pick<Item, "id" | "name" | "users" | "created" | "pub">>, summary: (id: string) => string | undefined, day: string): Late[][] {
  const since = Date.parse(addDays(day, -ALIKE.top.days)) / 1000, having = new Map<string, number>(), late: { x: Pick<Item, "id" | "name" | "users" | "created" | "pub">; words: string[] }[] = [];
  for (const x of store) {
    const { words: w } = take(x.name);
    for (const one of new Set(w)) having.set(one, (having.get(one) ?? 0) + 1);
    if (x.created && x.created >= since) late.push({ x, words: w });
  }
  const rows = late.flatMap(({ x, words: w }): Late[] => { const s = summary(x.id); return s ? [[x.id, new Date(x.created! * 1000).toISOString().slice(0, 10), x.users, x.pub?.id ?? null, x.name, s, w.map((one) => having.get(one)!)]] : []; });
  const per = Math.ceil(rows.length / ALIKE.shards) || 1;
  return Array.from({ length: ALIKE.shards }, (_, k) => rows.slice(k * per, (k + 1) * per));
}

// ---------------------------------------------------------------- the comparison

/** An extension on somebody's list. */
export interface Own { id: string; name: string; summary: string | null; publisher: string | null; created: string | null }
type Mine = Own & { t: Named; says: Set<string> };

/** The marks two names share when one is a letter away from the other: such a slip leaves the beginning or the end as it was. */
const ends = (s: string) => (s.length > 4 ? [`^${s.slice(0, 2)}`, `$${s.slice(-2)}`] : []);
const marks = (t: Named) => new Set([...t.words, `=${t.joined}`, `=${t.head}`, ...ends(t.joined), ...ends(t.head)]);

/** What is like each of `own`, by its id, the most alike first. `out`: the ones taken off the site. */
export async function lookalikes(own: Own[], files: (() => Promise<Late[]>)[], set: AlikeSet, today: string, out: ReadonlySet<string> = new Set()): Promise<Map<string, AlikeHit[]>> {
  const found = new Map<string, AlikeHit[]>(), by = new Map<string, Mine[]>(), since = addDays(today, -set.days);
  for (const x of own) {
    if (!x.summary) continue;
    const m: Mine = { ...x, t: take(x.name), says: words(x.summary) };
    for (const k of marks(m.t)) (by.get(k) ?? by.set(k, []).get(k)!).push(m);
  }
  if (!by.size) return found;
  for (const read of files) for (const [id, created, users, publisher, name, summary, names] of await read()) {
    if (created < since || out.has(id)) continue;
    const t = take(name), near = new Set([...marks(t)].flatMap((k) => by.get(k) ?? []));
    let says: Set<string> | null = null;
    for (const m of near) {
      if (m.id === id || (publisher && publisher === m.publisher) || (m.created && created <= m.created)) continue;
      const off = apart(m.t, t, set.words);
      if (off === null) continue;
      const alike = share(m.says, (says ??= words(summary)));
      if (alike < Math.min(set.alike, set.alikeCommon)) continue;
      // a slip in a word makes that word a rare one, so there all of them are looked at
      const both = off === 0.5 ? [] : names.filter((_, i) => m.t.words.includes(t.words[i])), rare = Math.min(...(both.length ? both : names));
      if (alike < (rare < set.common ? set.alike : set.alikeCommon)) continue;
      const hit: AlikeHit = { id, name, summary, users, created, how: off === 0 ? "same" : off < 1 ? "letter" : off === 1 ? "word" : "words", n: Math.max(1, Math.ceil(off)), alike };
      (found.get(m.id) ?? found.set(m.id, []).get(m.id)!).push(hit);
    }
  }
  for (const [id, hits] of found) found.set(id, hits.sort((a, b) => b.alike - a.alike || b.created.localeCompare(a.created) || a.id.localeCompare(b.id)));
  return found;
}

// ---------------------------------------------------------------- for the lists people made

const some = (n: number) => Array.from({ length: n }, () => "?").join(",");
/** D1 takes 100 values in a statement. */
const PER = 90;
async function owns(db: Db, ids: string[]): Promise<Own[]> {
  const out: Own[] = [];
  for (let i = 0; i < ids.length; i += PER) { const part = ids.slice(i, i + PER); out.push(...await all<Own>(db, `SELECT id, name, summary, publisher, created FROM items WHERE id IN (${some(part.length)})`, ...part)); }
  return out;
}
const maybe = async <T>(q: Promise<T[]>): Promise<T[]> => { try { return await q; } catch (e) { if (missingTable(e)) return []; throw e; } };

/** What is like each of these extensions under the conditions `set`, and the day of the list it was looked up in ("": none yet). */
export async function alikeOf(db: Db, ids: string[], set: AlikeSet, read: Read): Promise<{ day: string; found: Map<string, AlikeHit[]> }> {
  const { day, late } = await read<{ day: string; late?: number }>("/data/names/index.json", { day: "" });
  if (!set.on || !late || !ids.length) return { day: late ? day : "", found: new Map() };
  const [own, removed] = await Promise.all([owns(db, [...new Set(ids)]), maybe(all<{ id: string }>(db, "SELECT id FROM removed"))]);
  return { day, found: await lookalikes(own, Array.from({ length: late }, (_, k) => () => read<Late[]>(`/data/names/late-${k}.json`, [])), set, day, new Set(removed.map((r) => r.id))) };
}

type Mark = { user_id: string; item: string; other: string; ok: number; told: number | null };

/** GET /api/mine/alike. most: how many of the list are read for this person (mine.ts). */
export async function alikePage(env: AuthEnv & { DB?: Db }, c: Caller, most: number, read: Read, now = Date.now()): Promise<AlikePage> {
  const { set } = await alikeSetOf(env, now), db = env.ACCOUNTS!;
  if (!set.on || !env.DB) return { on: false, day: "", days: set.days, list: {} };
  const [mine, marks] = await Promise.all([
    all<{ item: string }>(db, "SELECT item FROM mine WHERE user_id = ? ORDER BY at, item LIMIT ?", c.person.id, most),
    all<Mark>(db, "SELECT item, other FROM mine_alike WHERE user_id = ? AND ok = 1", c.person.id),
  ]);
  const { day, found } = await alikeOf(env.DB, mine.map((m) => m.item), set, read), ok = new Set(marks.map((m) => m.item + m.other));
  const list: AlikePage["list"] = {};
  for (const [item, hits] of found) {
    const [passed, open] = [true, false].map((is) => hits.filter((h) => ok.has(item + h.id) === is));
    list[item] = { hits: open.slice(0, LIST.rows), more: Math.max(0, open.length - LIST.rows), passed: passed.slice(0, LIST.rows) };
  }
  return { on: true, day, days: set.days, list };
}

/** Marks one as no copy of theirs, or takes the mark back. Only for an extension on their list; not without end. */
export async function passAlike(db: AccountsDb, user: string, b: Record<string, unknown>): Promise<boolean> {
  const id = /^[a-p]{32}$/, item = String(b.item ?? ""), other = String(b.other ?? "");
  if (!id.test(item) || !id.test(other)) return false;
  if (b.on === false) { await all(db, "UPDATE mine_alike SET ok = 0 WHERE user_id = ? AND item = ? AND other = ?", user, item, other); return true; }
  const put = await all(db, `INSERT INTO mine_alike (user_id, item, other, ok) SELECT ?1, ?2, ?3, 1 WHERE EXISTS (SELECT 1 FROM mine WHERE user_id = ?1 AND item = ?2)
    AND (SELECT count(*) FROM mine_alike WHERE user_id = ?1) < ${ALIKE.marks} ON CONFLICT (user_id, item, other) DO UPDATE SET ok = 1 RETURNING 1`, user, item, other);
  return put.length > 0;
}

// ---------------------------------------------------------------- for the scheduled mail

/** One to tell somebody about: theirs, and the new one like it. */
export interface AlikeNews { item: string; mine: string; hit: AlikeHit }

/**
 * For these people, what has neither been told to them by mail nor been marked by them: by person, for each place on their list, so that the
 * mail can leave out what is past the end of theirs. The files are read once for all of them.
 */
export async function alikeNews(env: AuthEnv & { DB?: Db }, users: string[], read: Read, now = Date.now()): Promise<(user: string, most: number) => AlikeNews[]> {
  const { set } = await alikeSetOf(env, now), db = env.ACCOUNTS!, none = () => [];
  if (!set.on || !env.DB || !users.length) return none;
  const mine: { user_id: string; item: string; name: string }[] = [], marks: Mark[] = [];
  for (let i = 0; i < users.length; i += PER) {
    const part = users.slice(i, i + PER);
    mine.push(...await all<(typeof mine)[number]>(db, `SELECT user_id, item, name FROM mine WHERE user_id IN (${some(part.length)}) ORDER BY at, item`, ...part));
    marks.push(...await all<Mark>(db, `SELECT user_id, item, other FROM mine_alike WHERE user_id IN (${some(part.length)}) AND (ok = 1 OR told IS NOT NULL)`, ...part));
  }
  if (!mine.length) return none;
  const { found } = await alikeOf(env.DB, mine.map((m) => m.item), set, read), over = new Set(marks.map((m) => m.user_id + m.item + m.other));
  return (user, most) => mine.filter((m) => m.user_id === user).slice(0, most)
    .flatMap((m) => (found.get(m.item) ?? []).filter((h) => !over.has(user + m.item + h.id)).slice(0, ALIKE.perMail).map((hit) => ({ item: m.item, mine: m.name, hit })));
}
/** Written once the mail is out: the next one does not tell of them again. */
export const toldAlike = (db: AccountsDb, user: string, news: AlikeNews[], now: number) => news.map((n) =>
  db.prepare("INSERT INTO mine_alike (user_id, item, other, told) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, item, other) DO UPDATE SET told = excluded.told").bind(user, n.item, n.hit.id, now));
