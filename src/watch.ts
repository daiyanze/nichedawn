/**
 * The watchdog: once a day, well after the scan should be done, the Worker looks at the newest day in D1
 * and says so when it is not today. It catches what the scan's own checks cannot: a scan that never ran
 * (GitHub pauses schedules of quiet repositories, and its runners fail too). The message goes to Slack
 * and/or by e-mail when the Worker has those secrets, and to the Worker's log in any case.
 */
import type { Db } from "./items";

export interface WatchEnv {
  DB?: Db;
  SLACK_WEBHOOK_URL?: string;
  RESEND_API_KEY?: string;
  ALERT_EMAIL_FROM?: string;
  ALERT_EMAIL_TO?: string;
}

/** The day in Tokyo, where the scan's days are counted. */
export const tokyoDay = (now: number) => new Date(now + 9 * 3600_000).toISOString().slice(0, 10);

/** What to say when the newest scanned day is not today; null when all is well. */
export function staleMessage(latest: string | null, now: number): string | null {
  const day = tokyoDay(now);
  if (latest && latest >= day) return null;
  const late = latest ? Math.round((Date.parse(day) - Date.parse(latest)) / 864e5) : null;
  return `Nichedawn: no scan results for ${day}. ${latest ? `The newest day in the database is ${latest} (${late} day${late === 1 ? "" : "s"} old).` : "The database has no scanned day."} Check the scan workflow's last run.`;
}

export async function latestDay(db: Db): Promise<string | null> {
  try {
    return (await db.prepare("SELECT MAX(day) AS day FROM days").bind().all<{ day: string | null }>()).results[0]?.day ?? null;
  } catch (e) {
    if (/no such table/i.test(String((e as Error)?.message ?? e))) return null;
    throw e;
  }
}

/** Send `text` over every channel the Worker has settings for. Returns the channels used. */
export async function send(env: WatchEnv, text: string, post: typeof fetch = fetch): Promise<string[]> {
  const used: string[] = [];
  const json = (body: unknown, headers: Record<string, string> = {}) => ({ method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  if (env.SLACK_WEBHOOK_URL && (await post(env.SLACK_WEBHOOK_URL, json({ text }))).ok) used.push("slack");
  if (env.RESEND_API_KEY && env.ALERT_EMAIL_FROM && env.ALERT_EMAIL_TO) {
    const to = env.ALERT_EMAIL_TO.split(",").map((s) => s.trim()).filter(Boolean);
    const r = await post("https://api.resend.com/emails", json({ from: env.ALERT_EMAIL_FROM, to, subject: "Nichedawn: today's scan is missing", text }, { Authorization: `Bearer ${env.RESEND_API_KEY}` }));
    if (r.ok) used.push("email");
  }
  return used;
}

/** The daily check (the Worker's cron trigger). */
export async function watch(env: WatchEnv, now = Date.now(), post: typeof fetch = fetch): Promise<{ stale: boolean; sent: string[] }> {
  if (!env.DB) return { stale: false, sent: [] };
  const msg = staleMessage(await latestDay(env.DB), now);
  if (!msg) return { stale: false, sent: [] };
  const sent = await send(env, msg, post);
  console.error(msg, sent.length ? `(sent: ${sent.join(", ")})` : "(no alert channel configured)");
  return { stale: true, sent };
}
