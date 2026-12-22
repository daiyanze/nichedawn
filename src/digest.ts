/**
 * The day's alerts (alerts.ts) to whoever runs the site, once a day from the Worker's cron trigger: to Slack and/or by
 * mail, over each channel the Worker has settings for. Nothing goes out on a day without anything new, or while the site
 * does not have the day's scan yet; watch.ts is what says that a scan is missing.
 */
import { alertMail, dayAlerts, slackBody } from "./alerts";
import { HOME } from "./home";
import { addresses, FROM, notice, sendMail } from "./mail";
import type { DayData, DayMeta } from "./types";
import { tokyoDay, type WatchEnv } from "./watch";

/** Reads one of the site's data files, or gives the fallback when it is not there. */
export type Read = <T>(path: string, fallback: T) => Promise<T>;

/** Returns the channels used. */
export async function digest(env: WatchEnv, read: Read, now = Date.now(), post: typeof fetch = fetch): Promise<string[]> {
  if (!env.SLACK_WEBHOOK_URL && !(env.EMAIL && env.ALERT_EMAIL_TO)) return [];
  const today = tokyoDay(now), dayFile = (day: string) => read<DayData | null>(`/data/runs/${day}/day.json`, null);
  const d = await dayFile(today);
  if (!d) return [];
  const prev = Object.keys(await read<Record<string, DayMeta>>("/data/index/days.json", {})).filter((x) => x < today).sort().pop();
  const alerts = dayAlerts(d, prev ? await dayFile(prev) : null), used: string[] = [];
  if (!alerts.length) return [];
  if (env.SLACK_WEBHOOK_URL) {
    const r = await post(env.SLACK_WEBHOOK_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(slackBody(today, alerts, HOME)) }).catch((e) => String(e));
    if (typeof r !== "string" && r.ok) used.push("slack");
    else console.error("the day's alerts did not reach Slack:", typeof r === "string" ? r : `HTTP ${r.status}`);
  }
  if (env.EMAIL && env.ALERT_EMAIL_TO) {
    const error = await sendMail(env.EMAIL, addresses(env.ALERT_EMAIL_TO), alertMail(d, alerts, HOME));
    if (error) console.error("the day's alerts were not mailed:", error);
    else used.push("email");
  }
  return used;
}

/** The button on the monitoring page: a mail to the same addresses, and in plain words what stands in its way. */
export async function testMail(env: WatchEnv): Promise<{ to: string[] } | { error: string }> {
  const to = addresses(env.ALERT_EMAIL_TO ?? "");
  if (!to.length) return { error: "The secret ALERT_EMAIL_TO is not set." };
  if (!env.EMAIL) return { error: "This copy of the site cannot send mail." };
  const error = await sendMail(env.EMAIL, to, notice({ title: "Mail works", text: "The day's alerts and alarms will arrive at this address.", action: { label: "Open the monitoring page", href: `${HOME}/app/admin/monitor` } }));
  if (!error) return { to };
  console.error("test mail not sent:", error);
  return { error: /^E_SENDER_DOMAIN|^E_EMAIL_SENDING_NOT_READY/.test(error) ? `${FROM.address.split("@")[1]} is not set up yet under Email Sending in Cloudflare.` : `Cloudflare did not take the mail: ${error}` };
}
