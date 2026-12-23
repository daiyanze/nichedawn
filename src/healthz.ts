/**
 * /api/health: whether the site's two databases answer, and the newest day of data the pages show. The status page
 * (src/status) asks it every minute. It is open to anyone, so it says nothing more, and one answer is kept a few seconds.
 */
import type { AccountsDb } from "./auth";
import type { Db } from "./items";

export interface Health { ok: boolean; data?: boolean; accounts?: boolean; day?: string }
const KEEP_MS = 10_000, WAIT_MS = 5_000;
let kept: { at: number; health: Health } | null = null;

async function answers(what: string, ask: Promise<unknown>): Promise<boolean> {
  try {
    await Promise.race([ask, new Promise((_, no) => setTimeout(() => no(new Error("no answer in time")), WAIT_MS))]);
    return true;
  } catch (e) {
    console.error(`health, ${what}:`, e);
    return false;
  }
}

/** A copy of the site without one of the databases leaves that one out. */
export async function health(env: { DB?: Db; ACCOUNTS?: AccountsDb }, newest: () => Promise<string | undefined>, now = Date.now()): Promise<Response> {
  if (!kept || now - kept.at >= KEEP_MS) {
    const [data, accounts, day] = await Promise.all([
      env.DB && answers("scan database", env.DB.prepare("SELECT day FROM days ORDER BY day DESC LIMIT 1").bind().all()),
      env.ACCOUNTS && answers("accounts database", env.ACCOUNTS.prepare("SELECT id FROM user LIMIT 1").bind().all()),
      newest().catch(() => undefined),
    ]);
    kept = { at: now, health: { ok: data !== false && accounts !== false, data, accounts, day } };
  }
  return Response.json(kept.health, { status: kept.health.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
