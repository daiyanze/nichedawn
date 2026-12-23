/**
 * The Wins page: extensions people built from a term they found here. They send one in with a login, an administrator looks
 * whether it is theirs (/app/admin/wins), and only then does the page show it, with a link to the store and to their site.
 *
 * What is ours to say is kept apart from what the author says. The launch day and the users are the store's, the day the term
 * was first checked and the call on it are the scan's; that the extension was built because of it is the author's word, and
 * the page says so. The scan reads the ones shown every day (WINS_SQL, scripts/followed.ts).
 */
import type { AccountsDb, AuthEnv } from "./auth";
import { APP, OWN_EXTENSION, WINS } from "./config";
import { HOME } from "./home";
import { goneOf, idIn, itemBrief, latestOf, missingTable, type Db, type ItemRow, type Reading } from "./items";
import { sendMail, winAnswer } from "./mail";
import type { AdminWin, AdminWinDone, AdminWins, MyWin, MyWins, OwnExtension, WinShown, WinsPage } from "./me";
import { isOpen } from "./requests";
import { random } from "./tokens";
import { send, type WatchEnv } from "./watch";

export interface WinEnv extends AuthEnv, WatchEnv {}
export class WinError extends Error { constructor(public status: number, message: string) { super(message); } }

const DAY = 86400_000;
const all = async <T>(db: Db | AccountsDb, sql: string, ...v: unknown[]) => (await (db as Db).prepare(sql).bind(...v).all<T>()).results;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const line = (v: unknown) => str(v).replace(/\s+/g, " ");
const marks = (n: number) => Array.from({ length: n }, () => "?").join(",");
const taken = (e: unknown) => /UNIQUE constraint/i.test(String((e as Error)?.message ?? e));

/** The extensions on the page, for the scan. Not those of a banned account. */
export const WINS_SQL = "SELECT w.item FROM wins w JOIN user u ON u.id = w.user_id WHERE w.state = 'shown' AND coalesce(u.banned, 0) = 0 ORDER BY w.item";

// ---------------------------------------------------------------- the page

type Row = { item: string; term: string; found: string; said: string | null; said_day: string | null; words: string; by: string; site: string };

/** Ours, once the scan has read it in the store and as long as it is there. It was not built from a term, so it stays out of the list. */
export async function ownExtension(db: Db, id = OWN_EXTENSION): Promise<OwnExtension | null> {
  const x = id ? await itemBrief(db, id) : null;
  return x && !x.gone ? { id, name: x.item.name, users: x.latest?.users ?? null } : null;
}

/** GET /api/wins, for everybody. One whose extension was taken off this site on request is not there either. */
export async function winsPage(env: WinEnv): Promise<WinsPage> {
  const open = isOpen(env), db = env.DB;
  if (!db) return { open, list: [], own: null };
  const own = await ownExtension(db);
  if (!open) return { open, list: [], own };
  const rows = await all<Row>(env.ACCOUNTS!, `SELECT w.item, w.term, w.found, w.said, w.said_day, w.words, w."by", w.site FROM wins w JOIN user u ON u.id = w.user_id
    WHERE w.state = 'shown' AND coalesce(u.banned, 0) = 0 ORDER BY w.done DESC LIMIT ${WINS.most}`);
  if (!rows.length) return { open, list: [], own };
  const ids = rows.map((r) => r.item), of = marks(ids.length);
  const [items, read, gone] = await Promise.all([
    all<ItemRow>(db, `SELECT * FROM items WHERE id IN (${of})`, ...ids),
    all<Reading & { id: string }>(db, `SELECT id, day, users FROM users WHERE users IS NOT NULL AND id IN (${of}) ORDER BY day`, ...ids),
    all<{ id: string; day: string }>(db, `SELECT id, day FROM items_gone WHERE id IN (${of})`, ...ids),
  ]);
  const list = rows.flatMap((r): WinShown[] => {
    const x = items.find((i) => i.id === r.item);
    if (!x) return [];
    const history = read.filter((h) => h.id === r.item).map(({ day, users }) => ({ day, users })), latest = latestOf(x, history.at(-1));
    return [{ id: r.item, name: x.name, term: r.term, found: r.found, said: r.said && r.said_day ? { call: r.said, day: r.said_day } : null, launched: x.created, words: r.words, by: r.by, site: r.site, history, latest, gone: goneOf(x, gone.find((g) => g.id === r.item)) }];
  });
  return { open, list: list.sort((a, b) => (b.latest?.users ?? 0) - (a.latest?.users ?? 0)), own };
}

// ---------------------------------------------------------------- sending one in

export async function myWins(db: AccountsDb, user: string): Promise<MyWins> {
  return { list: await all<MyWin>(db, "SELECT id, at, item, name, term, state, reply FROM wins WHERE user_id = ? AND state <> 'withdrawn' ORDER BY at DESC, id LIMIT 50", user) };
}

/** An address a visitor can be sent to; "" for none, null when it is not one. */
function siteOf(v: string): string | null {
  if (!v) return "";
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(v) ? v : `https://${v}`);
    return (u.protocol === "https:" || u.protocol === "http:") && u.hostname.includes(".") && !u.username && !u.password && u.href.length <= WINS.site ? u.href : null;
  } catch {
    return null;
  }
}

/** What the scan knew of the term: the first day it checked it, and its call on the last scan day up to the launch. */
async function calls(db: Db, typed: string, launched: string | null) {
  const words = typed.toLowerCase();
  let rows: { day: string; verdict: string }[] = [];
  try {
    rows = await all(db, "SELECT day, verdict FROM judged WHERE term = ? ORDER BY day", words);
  } catch (e) {
    if (!missingTable(e)) throw e;
  }
  if (!rows.length) throw new WinError(404, "The scan has not checked that term. Copy it as it is written on its page here.");
  const said = launched ? rows.filter((r) => r.day <= launched).at(-1) : undefined;
  return { term: words, found: rows[0].day, said: said ?? null };
}

export async function sendWin(env: WinEnv, person: { id: string }, b: Record<string, unknown>, later: (p: Promise<unknown>) => void, now = Date.now()): Promise<MyWins> {
  if (!isOpen(env)) throw new WinError(404, "This is not open yet.");
  if (!env.DB) throw new WinError(503, "The extension database is not connected.");
  const db = env.ACCOUNTS!, item = idIn(str(b.item)), typed = line(b.term), words = str(b.words), proof = str(b.proof), by = line(b.by), site = siteOf(str(b.site));
  if (!item) throw new WinError(400, "That is not the address of an extension in the Chrome Web Store.");
  if (!typed) throw new WinError(400, "Say which term you built it for.");
  if (site === null) throw new WinError(400, "That is not the address of a website.");
  if (words.length > WINS.words || proof.length > WINS.words || by.length > WINS.by || typed.length > 80) throw new WinError(400, "That is too long.");
  if (b.mine !== true) throw new WinError(400, "Only whoever publishes the extension can send it in.");
  const [x] = await all<{ name: string; created: string | null }>(env.DB, "SELECT name, created FROM items WHERE id = ?", item);
  if (!x) throw new WinError(404, "Nichedawn has not read that extension yet. A new one is here about a day after its launch.");
  const { term, found, said } = await calls(env.DB, typed, x.created);
  const [had] = await all<{ mine: number; shown: number; day: number }>(db, `SELECT coalesce(sum(item = ?1 AND user_id = ?2 AND state = 'open'), 0) AS mine, coalesce(sum(item = ?1 AND state = 'shown'), 0) AS shown,
    coalesce(sum(user_id = ?2 AND at > ?3), 0) AS day FROM wins`, item, person.id, now - DAY);
  if (had.shown) throw new WinError(409, "That extension is on the page already.");
  if (had.mine) throw new WinError(409, "You have sent that one in already. We are looking at it.");
  if (had.day >= WINS.perDay) throw new WinError(429, "That is enough for one day. Send the next one tomorrow.");
  await all(db, `INSERT INTO wins (id, user_id, at, item, name, term, found, said, said_day, words, "by", site, proof, lang) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    random(16), person.id, now, item, x.name, term, found, said?.verdict ?? null, said?.day ?? null, words, by, site, proof, b.lang === "zh" ? "zh" : "en");
  later(send(env, { title: "An extension was sent in for the Wins page", text: `${x.name}, built for “${term}”.`, action: { label: "Look at it", href: `${HOME}${APP}/admin/wins` } }).catch((e) => console.error("win note:", e)));
  return myWins(db, person.id);
}

/** Off the page at once, or no longer asked for. What the author wrote goes with it; the rest stays for a day, for the limit. */
export async function withdrawWin(db: AccountsDb, person: { id: string }, id: string, now = Date.now()): Promise<MyWins> {
  const hit = await all(db, `UPDATE wins SET state = 'withdrawn', done = ?, words = '', "by" = '', site = '', proof = '', reply = NULL WHERE id = ? AND user_id = ? AND state <> 'withdrawn' RETURNING id`, now, id, person.id);
  if (!hit.length) throw new WinError(404, "No such entry.");
  return myWins(db, person.id);
}

// ---------------------------------------------------------------- the admin page

const COLS = `w.id, w.at, w.item, w.name, w.term, w.found, w.said, w.said_day AS saidDay, w.words, w."by", w.site, w.proof, w.lang, w.state, w.done, w.reply, w.replied, u.email`;
type AdminRow = Omit<AdminWin, "launched" | "users">;

export const countWins = async (db: AccountsDb) => (await all<{ n: number }>(db, "SELECT count(*) AS n FROM wins WHERE state = 'open'"))[0].n;

/** With the store's launch day and users, to look at beside what the author says. */
async function facts(env: WinEnv, rows: AdminRow[]): Promise<AdminWin[]> {
  const ids = [...new Set(rows.map((r) => r.item))].slice(0, 100);
  const items = env.DB && ids.length ? await all<{ id: string; created: string | null; users: number | null }>(env.DB, `SELECT id, created, users FROM items WHERE id IN (${marks(ids.length)})`, ...ids) : [];
  return rows.map((r) => { const x = items.find((i) => i.id === r.item); return { ...r, replied: !!r.replied, launched: x?.created ?? null, users: x?.users ?? null }; });
}

/** The ones that wait first, the oldest of them on top. */
export async function listWins(env: WinEnv): Promise<AdminWins> {
  return { list: await facts(env, await all<AdminRow>(env.ACCOUNTS!, `SELECT ${COLS} FROM wins w JOIN user u ON u.id = w.user_id WHERE w.state <> 'withdrawn'
    ORDER BY w.state <> 'open', CASE WHEN w.state = 'open' THEN w.at ELSE -w.done END, w.id LIMIT 100`)) };
}

/** Puts one on the page (show), or says no or takes it down again (decline), with a mail when there is something to say. */
export async function handleWin(env: WinEnv, act: string, b: Record<string, unknown>, admin: string, now: number): Promise<AdminWinDone> {
  const db = env.ACCOUNTS!, id = str(b.id), text = str(b.reply), state = act === "show" ? "shown" : act === "decline" ? "declined" : null;
  if (!state) throw new WinError(404, "Not found.");
  if (text.length > WINS.reply) throw new WinError(400, "That is too long.");
  const one = async () => (await all<AdminRow>(db, `SELECT ${COLS} FROM wins w JOIN user u ON u.id = w.user_id WHERE w.id = ? AND w.state <> 'withdrawn'`, id))[0];
  if (!(await one())) throw new WinError(404, "No such entry.");
  let hit: unknown[];
  try {
    hit = await all(db, "UPDATE wins SET state = ?, done = ?, reply = ?, replied = 0 WHERE id = ? AND state NOT IN (?, 'withdrawn') RETURNING id", state, now, text || null, id, state);
  } catch (e) {
    if (taken(e)) throw new WinError(409, "Another entry of that extension is on the page.");
    throw e;
  }
  if (!hit.length) throw new WinError(409, "Somebody was faster: open the page again.");
  await all(db, "INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, ?, ?)", now, admin, `win-${act}`, id);
  let error: string | null = null;
  const r = await one();
  if (text && r) {
    error = env.EMAIL ? await sendMail(env.EMAIL, [r.email], winAnswer(r.lang, { name: r.name, text })) : "no mail binding";
    if (error) console.error("win mail not sent:", error);
    else await all(db, "UPDATE wins SET replied = 1 WHERE id = ?", id);
  }
  return { ...(await listWins(env)), error };
}

/** Once a day: what was withdrawn or not taken goes after its time. */
export async function sweepWins(db: AccountsDb, now = Date.now()) {
  await all(db, "DELETE FROM wins WHERE (state = 'withdrawn' AND done < ?) OR (state = 'declined' AND done < ?)", now - 2 * DAY, now - WINS.keepDays * DAY);
}
