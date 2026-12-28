/**
 * Tells whoever runs the site that a part of it is down, and again when it is back: by mail and to Slack (watch.ts), over this Worker's own
 * settings, so it does not take the site to say that the site is down. An outage is the one the page shows: two checks in a row that failed.
 *
 * What was told is written down after it went out, so a message that could not be sent is tried again with the next check.
 * Data that is only late is left to the site's own daily check.
 */
import { send, type Note, type WatchEnv } from "../watch";
import { STATUS_PAGE } from "../home";
import type { Part } from "./checks";
import type { StatusDb } from "./store";

const MINUTE = 60_000, HOUR = 60 * MINUTE;
export const TELL = {
  /** an outage that ended longer ago than this is no news any more */
  freshMs: 6 * HOUR,
  /** messages in any 24 hours: a site that comes and goes all day must not use up the mails the login codes need */
  perDay: 20,
};
export const TOLD = "CREATE TABLE IF NOT EXISTS told (part TEXT, start INTEGER, what TEXT, at INTEGER NOT NULL, PRIMARY KEY (part, start, what))";

const NAMES: Record<Part, string> = { site: "the website", data: "the extension database", accounts: "the accounts database", mcp: "the MCP server", scan: "today's data" };
interface Row { part: Part; start: number; end: number | null }
const list = (rows: Row[]) => rows.map((r) => NAMES[r.part]).join(", ");
const time = (at: number) => `${new Date(at + 9 * HOUR).toISOString().slice(11, 16)} in Tokyo`;
export const lasted = (ms: number) => { const m = Math.max(1, Math.round(ms / MINUTE)), h = Math.floor(m / 60); return h ? `${h} h ${m % 60} min` : `${m} min`; };

/** One message for all of it: when everything stops at once that is one piece of news. */
export function outageNote(down: Row[], back: Row[]): Note {
  const said = [
    ...(down.length ? [`Not answering since ${time(Math.min(...down.map((r) => r.start)))}: ${list(down)}.`] : []),
    ...(back.length ? [`Answering again: ${back.map((r) => `${NAMES[r.part]} (down for ${lasted(r.end! - r.start)})`).join(", ")}.`] : []),
  ];
  return { title: down.length ? `Nichedawn is down: ${list(down)}` : `Nichedawn is back: ${list(back)}`, text: said.join(" "), action: { label: "Open the status page", href: STATUS_PAGE } };
}

/** After each check. Gives what was sent, or null. */
export async function tell(db: StatusDb, env: WatchEnv, at: number, post: typeof fetch = fetch): Promise<Note | null> {
  const has = (what: string) => `EXISTS (SELECT 1 FROM told t WHERE t.part = i.part AND t.start = i.start AND t.what = '${what}')`;
  // an outage that was over before anybody heard of it is told in neither way: the page has it
  const rows = (await db.prepare(`SELECT part, start, end FROM incidents i WHERE state = 'down' AND (end IS NULL AND NOT ${has("down")} OR end >= ? AND ${has("down")} AND NOT ${has("back")}) ORDER BY start`).bind(at - TELL.freshMs).all<Row>()).results;
  if (!rows.length) return null;
  const [{ n }] = (await db.prepare("SELECT count(DISTINCT at) AS n FROM told WHERE at > ?").bind(at - 24 * HOUR).all<{ n: number }>()).results;
  if (n >= TELL.perDay) return null;
  const note = outageNote(rows.filter((r) => r.end === null), rows.filter((r) => r.end !== null));
  if (!(await send(env, note, post)).length) return null;
  await db.batch(rows.map((r) => db.prepare("INSERT OR IGNORE INTO told (part, start, what, at) VALUES (?, ?, ?, ?)").bind(r.part, r.start, r.end === null ? "down" : "back", at)));
  return note;
}
