/**
 * Corrections and removals: a publisher asks with the form at /app/removal, a mail asks them to confirm the address, and an
 * administrator handles it at /app/admin/requests. Taking an extension off the site is removed.ts; a correction reads its
 * store page again, because everything here is what the store says. Requests are in the accounts database, apart from the
 * scan's, since they carry an address.
 */
import { sameSite } from "./account";
import { loginMode, type AccountsDb, type AuthEnv } from "./auth";
import { row, upsertSql } from "./backfill";
import { APP, REQUESTS } from "./config";
import { HOME } from "./home";
import { idIn, missingTable, type Db } from "./items";
import { network, visitor } from "./limit";
import { StoreBusy } from "./live";
import { requestAnswer, requestReceived, sendMail } from "./mail";
import type { AdminRequest, AdminRequestDone, AdminRequests, RequestForm, RequestKind, RequestSent, RequestState } from "./me";
import { dropKept, putBack, takeOut } from "./removed";
import { storePage } from "./storepage";
import { random, sha256 } from "./tokens";
import { send, tokyoDay, type Note, type WatchEnv } from "./watch";

export interface RequestEnv extends AuthEnv, WatchEnv { DB?: Db }
export class RequestError extends Error { constructor(public status: number, message: string) { super(message); } }

const PAGE = `${HOME}${APP}/admin/requests`;
const DAY = 86400_000;
const all = async <T>(db: Db, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;
const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const ADDRESS = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/;

/** The form is open once somebody can log in and answer; until then the page points to GitHub. */
export const isOpen = (env: AuthEnv) => loginMode(env) !== "off" && !!env.ADMIN_EMAILS?.trim();

// ---------------------------------------------------------------- the form

export async function requestApi(req: Request, url: URL, env: RequestEnv, later: (p: Promise<unknown>) => void, now = Date.now()): Promise<Response> {
  const open = isOpen(env);
  if (req.method === "GET" && url.pathname === "/api/request") return json({ open, days: REQUESTS.days, words: REQUESTS.words } satisfies RequestForm);
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  if (!sameSite(req, url)) return json({ error: "Not from this site." }, 403);
  if (!open) return json({ error: "The form is not open yet." }, 404);
  const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  try {
    return json(url.pathname === "/api/request" ? await submit(req, url, env, b, later, now) : await confirm(env.ACCOUNTS!, str(b.key), now));
  } catch (e) {
    if (e instanceof RequestError) return json({ error: e.message }, e.status);
    throw e;
  }
}

async function submit(req: Request, url: URL, env: RequestEnv, b: Record<string, unknown>, later: (p: Promise<unknown>) => void, now: number): Promise<RequestSent> {
  const kind: RequestKind | null = b.kind === "remove" || b.kind === "correct" ? b.kind : null, item = idIn(str(b.item)), words = str(b.words), email = str(b.email).toLowerCase(), lang = b.lang === "zh" ? "zh" : "en";
  if (!kind) throw new RequestError(400, "Say what should be done.");
  if (!item) throw new RequestError(400, "That is not the address of an extension in the Chrome Web Store.");
  if (email.length > 254 || !ADDRESS.test(email)) throw new RequestError(400, "That is not an e-mail address.");
  if (kind === "correct" && !words) throw new RequestError(400, "Say what is wrong and what it should be.");
  if (words.length > REQUESTS.words) throw new RequestError(400, "That is too long.");
  const db = env.ACCOUNTS!, from = await sha256(`${env.AUTH_SECRET}:${network(visitor(req))}`);
  const name = await nameOf(env.DB, item);
  if (name === null) throw new RequestError(404, "Nichedawn has no entry for that extension.");
  const key = random(32);
  // counted and written down in one statement: many sent at once cannot pass a limit
  const [mine] = await all(db, `INSERT INTO requests (id, at, kind, item, name, email, lang, words, key, visitor) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10 FROM (
    SELECT count(*) AS day, coalesce(sum(email = ?6), 0) AS address, coalesce(sum(visitor = ?10), 0) AS visitor FROM requests WHERE at > ?11)
    WHERE address < ?12 AND visitor < ?13 AND day < ?14 RETURNING id`, random(16), now, kind, item, name, email, lang, words, await sha256(key), from, now - DAY, REQUESTS.perDayPerAddress, REQUESTS.perDayPerVisitor, REQUESTS.perDay);
  if (!mine) throw new RequestError(429, "Too many requests today. Try again tomorrow.");
  // it is written down by now: a mail that does not go out must not lose it
  const error = env.EMAIL ? await sendMail(env.EMAIL, [email], requestReceived(lang, { kind, name, days: REQUESTS.days, href: `${url.origin}${APP}/removal?confirm=${key}` })) : "no mail binding";
  if (error) console.error("request mail not sent:", error);
  later(send(env, { title: kind === "remove" ? "A removal was asked for" : "A correction was asked for", text: `${name}.`, action: { label: "Open the requests", href: PAGE } }).catch((e) => console.error("request note:", e)));
  return { name, mailed: !error };
}

/** The extension's name; null when the site has nothing on it. Without the scan's database the id has to do. */
async function nameOf(db: Db | undefined, id: string): Promise<string | null> {
  if (!db) return id;
  try {
    return (await all<{ name: string | null }>(db, "SELECT name FROM items WHERE id = ?", id)).map((r) => r.name || id)[0] ?? null;
  } catch (e) {
    if (missingTable(e)) return id;
    throw e;
  }
}

/** The link in the mail was opened and its button pressed: the address belongs to whoever sent the form. */
async function confirm(db: AccountsDb, key: string, now: number): Promise<{ name: string }> {
  const [r] = key ? await all<{ id: string; name: string }>(db, "SELECT id, name FROM requests WHERE key = ?", await sha256(key)) : [];
  if (!r) throw new RequestError(404, "This link is not known, or its request has been deleted.");
  await all(db, "UPDATE requests SET confirmed = coalesce(confirmed, ?) WHERE id = ?", now, r.id);
  return { name: r.name };
}

// ---------------------------------------------------------------- the admin page

const COLS = "id, at, kind, item, name, email, lang, words, confirmed, state, done, reply, replied";
const shown = (r: AdminRequest): AdminRequest => ({ ...r, replied: !!r.replied });

export const countOpen = async (db: Db) => (await all<{ n: number }>(db, "SELECT count(*) AS n FROM requests WHERE state = 'open'"))[0].n;

export async function listRequests(db: Db, now: number): Promise<AdminRequests> {
  const [open, closed] = await Promise.all([
    all<AdminRequest>(db, `SELECT ${COLS} FROM requests WHERE state = 'open' ORDER BY at, id LIMIT 200`),
    all<AdminRequest>(db, `SELECT ${COLS} FROM requests WHERE state <> 'open' ORDER BY done DESC, id LIMIT 50`),
  ]);
  return { now, days: REQUESTS.days, undoDays: REQUESTS.undoDays, list: [...open, ...closed].map(shown) };
}

const one = async (db: Db, id: string): Promise<AdminRequest> => {
  const [r] = await all<AdminRequest>(db, `SELECT ${COLS} FROM requests WHERE id = ?`, id);
  if (!r) throw new RequestError(404, "No such request.");
  return shown(r);
};

const ENDS: Record<string, RequestState> = { remove: "removed", correct: "corrected", decline: "declined" };

/** Handles a request (remove, correct or decline), with a reply by mail when there is one, or opens a handled one again (undo). */
export async function handle(env: RequestEnv, id: string, act: string, reply: string, admin: string, now: number): Promise<AdminRequestDone> {
  const db = env.ACCOUNTS!, r = await one(db, id), state = Object.hasOwn(ENDS, act) ? ENDS[act] : null, text = reply.trim();
  if (!state && act !== "undo") throw new RequestError(404, "Not found.");
  if (state ? r.state !== "open" : r.state === "open") throw new RequestError(409, "Somebody was faster: open the page again.");
  if (text.length > REQUESTS.words) throw new RequestError(400, "That is too long.");
  if (act === "remove" || (act === "undo" && r.state === "removed")) {
    if (!env.DB) throw new RequestError(503, "The extension database is not connected.");
    if (act === "remove") await takeOut(env.DB, { id: r.item, name: r.name }, now);
    else await putBack(env.DB, r.item);
  }
  await db.batch([
    state ? db.prepare("UPDATE requests SET state = ?, done = ?, reply = ?, replied = 0 WHERE id = ?").bind(state, now, text || null, id) : db.prepare("UPDATE requests SET state = 'open', done = NULL, reply = NULL, replied = 0 WHERE id = ?").bind(id),
    db.prepare("INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, ?, ?)").bind(now, admin, `request-${act}`, r.item),
  ] as unknown as D1PreparedStatement[]);
  let error: string | null = null;
  if (state && text) {
    error = env.EMAIL ? await sendMail(env.EMAIL, [r.email], requestAnswer(r.lang, { name: r.name, text })) : "no mail binding";
    if (error) console.error("reply not sent:", error);
    else await all(db, "UPDATE requests SET replied = 1 WHERE id = ?", id);
  }
  return { request: await one(db, id), error };
}

/** Reads the extension's store page now instead of on its turn, and says what the entry holds afterwards. */
export async function reread(env: RequestEnv, id: string, now: number): Promise<{ changed: string[] }> {
  const r = await one(env.ACCOUNTS!, id);
  if (!env.DB) throw new RequestError(503, "The extension database is not connected.");
  const x = await storePage(r.item).catch((e) => { if (e instanceof StoreBusy) throw new RequestError(503, "The store asked us to wait. Try again later."); throw e; });
  if (!x) throw new RequestError(404, "The store has no page for this extension.");
  const FIELDS = ["name", "category", "created", "updated", "site", "summary", "rating", "users"], read = () => all<Record<string, unknown>>(env.DB!, `SELECT ${FIELDS.join(", ")} FROM items WHERE id = ?`, r.item);
  const [was] = await read();
  for (const sql of upsertSql([row({ ...x, read: tokyoDay(now) })])) await all(env.DB, sql);
  const [is] = await read();
  return { changed: FIELDS.filter((f) => was?.[f] !== is?.[f]) };
}

// ---------------------------------------------------------------- once a day

/** What to say when a request has waited too long; null when none has. */
export async function overdue(db: Db, now = Date.now()): Promise<Note | null> {
  const [r] = await all<{ n: number; first: number | null }>(db, "SELECT count(*) AS n, min(at) AS first FROM requests WHERE state = 'open' AND at < ?", now - REQUESTS.remindDays * DAY);
  if (!r.n) return null;
  return { title: `${r.n} ${r.n === 1 ? "request is" : "requests are"} waiting`, text: `The oldest came ${Math.floor((now - r.first!) / DAY)} days ago. The form promises an answer within ${REQUESTS.days} days.`, action: { label: "Open the requests", href: PAGE } };
}

export async function sweepRequests(env: RequestEnv, now = Date.now()) {
  await all(env.ACCOUNTS!, "UPDATE requests SET visitor = NULL WHERE visitor IS NOT NULL AND at < ?", now - 2 * DAY);
  await all(env.ACCOUNTS!, "DELETE FROM requests WHERE state <> 'open' AND done < ?", now - REQUESTS.keepDays * DAY);
  if (env.DB) await dropKept(env.DB, now - REQUESTS.undoDays * DAY);
}
