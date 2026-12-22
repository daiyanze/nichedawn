/**
 * Send the day's alerts (see src/alerts.ts) to Slack and/or by e-mail. Each channel is used only when its
 * settings are present; with none, or with nothing new on the day, the script does nothing.
 *
 *   bun run notify [DATA_DIR] [--day YYYY-MM-DD] [--dry]
 *
 *   SLACK_WEBHOOK_URL                               a Slack incoming webhook (or anything that takes {"text": …})
 *   ALERT_EMAIL_TO                                  addresses for the e-mail, separated by commas. It goes through Cloudflare, with
 *                                                   CLOUDFLARE_ACCOUNT_ID and a CLOUDFLARE_API_TOKEN that may edit Email Sending
 *   SITE_URL                                        the site's address, to link each alert (optional)
 */
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { alertMail, dayAlerts, slackBody } from "../src/alerts";
import { addresses, postMail } from "../src/mail";
import { today } from "../src/pipeline";
import type { DayData } from "../src/types";

const args: string[] = process.argv.slice(2);
const di = args.indexOf("--day");
const day = di >= 0 ? args[di + 1] : today();
const dry = args.includes("--dry");
const data = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--day") ?? "data";
const origin = (process.env.SITE_URL ?? "").replace(/\/+$/, "");

const read = async (d: string) => JSON.parse(await Bun.file(join(data, "runs", d, "day.json")).text()) as DayData;
if (!existsSync(join(data, "runs", day, "day.json"))) {
  console.log(`no scan for ${day}: nothing to send`);
  process.exit(0);
}
const prev = (await readdir(join(data, "runs"))).filter((d) => d < day && existsSync(join(data, "runs", d, "day.json"))).sort().pop();
const scanned = await read(day), alerts = dayAlerts(scanned, prev ? await read(prev) : null);
console.log(`${day}: ${alerts.length} alert(s) compared with ${prev ?? "nothing"}`);
if (!alerts.length) process.exit(0);

let failed = false;
/** One channel: `send` answers what went wrong, or null. */
async function over(name: string, body: unknown, send: () => Promise<string | null>) {
  if (dry) return void console.log(`[dry] ${name}:`, JSON.stringify(body).slice(0, 400));
  const error = await send().catch((e) => String(e));
  if (error) failed = true;
  console[error ? "error" : "log"](`${name}: ${error ?? "sent"}`);
}
const { SLACK_WEBHOOK_URL, ALERT_EMAIL_TO, CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN } = process.env;
if (SLACK_WEBHOOK_URL) {
  const body = slackBody(day, alerts, origin);
  await over("slack", body, async () => {
    const r = await fetch(SLACK_WEBHOOK_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return r.ok ? null : `HTTP ${r.status} ${(await r.text()).slice(0, 200)}`;
  });
}
if (ALERT_EMAIL_TO) {
  const mail = alertMail(scanned, alerts, origin);
  await over("email", { subject: mail.subject, text: mail.text }, () => (CLOUDFLARE_ACCOUNT_ID && CLOUDFLARE_API_TOKEN ? postMail(CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, addresses(ALERT_EMAIL_TO), mail) : Promise.resolve("CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN is missing")));
}
if (!SLACK_WEBHOOK_URL && !ALERT_EMAIL_TO) console.log("no channel configured (SLACK_WEBHOOK_URL or ALERT_EMAIL_TO)");
if (failed) process.exit(1);
