/**
 * The status page: a Worker of its own ("nichedawn-status", status.jsonc) with its own database, so that a broken deploy
 * or a full database of the site does not take it down too. Every minute it asks the site as a visitor would (checks.ts)
 * and writes down what it saw (store.ts), and says so when a part stops or is back (tell.ts); the page (page.ts) is drawn from that. What it does share with the site is
 * Cloudflare: when all of Cloudflare is down, so is this.
 */
import icon from "../../web/icons/icon.svg" with { type: "text" };
import { HOME } from "../home";
import { check } from "./checks";
import { statusFeed, statusPage, type Lang } from "./page";
import type { WatchEnv } from "../watch";
import { tell } from "./tell";
import { prepare, read, record, type Known, type StatusDb } from "./store";

/** The channels of watch.ts; without them the page alone says it. */
interface Env extends Omit<WatchEnv, "DB"> { DB: StatusDb }

/** What was read last, for a few seconds: many people look at once when something is down. */
let kept: { at: number; known: Known } | null = null;
const KEEP_MS = 15_000;
async function known(db: StatusDb, at: number): Promise<Known> {
  if (kept && at - kept.at < KEEP_MS) return kept.known;
  // before the first check has made the tables
  const k = await read(db, at).catch((e): Known => { if (/no such table/i.test(String(e))) return { now: [], days: [], incidents: [] }; throw e; });
  kept = { at, known: k };
  return k;
}

let ready = false;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const { pathname, origin } = new URL(req.url), at = Date.now();
    const send = (body: string, type: string, seconds = 15) => new Response(body, { headers: { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": `public, max-age=${seconds}` } });
    if (pathname === "/icon.svg") return send(icon, "image/svg+xml", 86400);
    const m = pathname.match(/^\/(zh)?(?:\/?(feed\.xml))?$/), lang: Lang = m?.[1] ? "zh" : "en";
    if (!m) return new Response("Not found", { status: 404 });
    const k = await known(env.DB, at);
    return m[2] ? send(statusFeed(k, lang, origin), "application/atom+xml") : send(statusPage(k, lang, HOME, at), "text/html");
  },
  async scheduled(_event: ScheduledController, env: Env): Promise<void> {
    if (!ready) { await prepare(env.DB); ready = true; }
    const at = Date.now();
    await record(env.DB, await check(HOME, fetch, at), at);
    await tell(env.DB, { SLACK_WEBHOOK_URL: env.SLACK_WEBHOOK_URL, EMAIL: env.EMAIL, ALERT_EMAIL_TO: env.ALERT_EMAIL_TO }, at);
  },
};
