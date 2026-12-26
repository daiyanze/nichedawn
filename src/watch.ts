/**
 * The watchdog: once a day, well after the scan should be done, the Worker looks at the newest day in D1
 * and says so when it is not today. It catches what the scan's own checks cannot: a scan that never ran
 * (GitHub pauses schedules of quiet repositories, and its runners fail too). The message goes to Slack
 * and/or by e-mail when the Worker has those secrets, and to the Worker's log in any case.
 */
import type { Db } from "./items";
import { addresses, notice, sendMail, type MailBinding } from "./mail";

export const SCAN_RUNS = "https://github.com/daiyanze/nichedawn/actions/workflows/scan.yml";

export interface WatchEnv {
  DB?: Db;
  SLACK_WEBHOOK_URL?: string;
  EMAIL?: MailBinding;
  ALERT_EMAIL_TO?: string;
}

/** The day in Tokyo, where the scan's days are counted. */
export const tokyoDay = (now: number) => new Date(now + 9 * 3600_000).toISOString().slice(0, 10);

/** action: the button of the mail, the scan's runs when left out. */
export interface Note { title: string; text: string; action?: { label: string; href: string } }
const line = (n: Note) => `Nichedawn: ${n.title}. ${n.text}`;

/** What to say when the newest scanned day is not today; null when all is well. */
export function staleMessage(latest: string | null, now: number, said: string | null = null): Note | null {
  const day = tokyoDay(now);
  if (latest && latest >= day) return null;
  const late = latest ? Math.round((Date.parse(day) - Date.parse(latest)) / 864e5) : null;
  return { title: `The scan of ${day} is missing`, text: `${latest ? `The newest day in the database is ${latest} (${late} day${late === 1 ? "" : "s"} old).` : "The database has no scanned day."}${said ? ` The scan ran, and stopped with: ${said}.` : ""}` };
}

export async function latestDay(db: Db): Promise<string | null> {
  try {
    return (await db.prepare("SELECT MAX(day) AS day FROM days").bind().all<{ day: string | null }>()).results[0]?.day ?? null;
  } catch (e) {
    if (/no such table/i.test(String((e as Error)?.message ?? e))) return null;
    throw e;
  }
}

/** What today's scan said when it failed (scripts/ran.ts writes it down); null when it did not run or there is no such table yet. */
async function scanSaid(db: Db, now: number): Promise<string | null> {
  try {
    const from = Date.parse(`${tokyoDay(now)}T00:00:00+09:00`);
    return (await db.prepare("SELECT said FROM runs WHERE job = 'scan' AND ok = 0 AND started >= ?1 ORDER BY started DESC LIMIT 1").bind(from).all<{ said: string | null }>()).results[0]?.said ?? null;
  } catch {
    return null;
  }
}

/** Say it over every channel the Worker has settings for. Returns the channels used. */
export async function send(env: WatchEnv, note: Note, post: typeof fetch = fetch): Promise<string[]> {
  const used: string[] = [], action = note.action ?? { label: "See the scan's runs on GitHub", href: SCAN_RUNS };
  if (env.SLACK_WEBHOOK_URL && (await post(env.SLACK_WEBHOOK_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: `${line(note)} ${action.href}` }) })).ok) used.push("slack");
  if (env.EMAIL && env.ALERT_EMAIL_TO) {
    const error = await sendMail(env.EMAIL, addresses(env.ALERT_EMAIL_TO), notice({ ...note, action }));
    if (error) console.error("alert mail not sent:", error);
    else used.push("email");
  }
  return used;
}

/** The daily check (the Worker's cron trigger). */
export async function watch(env: WatchEnv, now = Date.now(), post: typeof fetch = fetch): Promise<{ stale: boolean; sent: string[] }> {
  if (!env.DB) return { stale: false, sent: [] };
  const latest = await latestDay(env.DB);
  if (!staleMessage(latest, now)) return { stale: false, sent: [] };
  const msg = staleMessage(latest, now, await scanSaid(env.DB, now))!;
  const sent = await send(env, msg, post);
  console.error(line(msg), sent.length ? `(sent: ${sent.join(", ")})` : "(no alert channel configured)");
  return { stale: true, sent };
}
