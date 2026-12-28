/** When the site's own counts (traffic.ts) are a reason to worry. Pure: the monitoring page, the daily mail and the one after a bad hour use the same rules. */
import { TRAFFIC } from "./config";
import { HOME } from "./home";
import type { AdminMonitor } from "./me";

export const tooManyErrors = (m: Pick<AdminMonitor, "requests" | "errors">) => m.errors >= TRAFFIC.alarmErrors && m.errors > m.requests * TRAFFIC.alarmShare;
export const nearlyFull = (q: AdminMonitor["quotas"][number]) => q.used >= q.of * TRAFFIC.alarmFull;

const QUOTA: Record<AdminMonitor["quotas"][number]["id"], string> = { size: "database storage", mail: "mails", rows: "database rows read", requests: "requests" };
/** What to say about the last day, once a day; null when all is well. */
export function alarm(m: AdminMonitor): { title: string; text: string; action: { label: string; href: string } } | null {
  const full = m.quotas.filter(nearlyFull), said = [
    ...(tooManyErrors(m) ? [`${m.errors} of ${m.requests} requests failed in the last 24 hours, most recently: ${m.faults[0]?.message ?? "unknown"} (${m.faults[0]?.path ?? "?"}).`] : []),
    ...full.map((q) => `This month's ${QUOTA[q.id]} are at ${Math.round((q.used / q.of) * 100)}% of what the plan includes.`),
  ];
  return said.length ? { title: tooManyErrors(m) ? "Many requests fail" : "A plan's limit is close", text: said.join(" "), action: { label: "Open monitoring", href: `${HOME}/app/admin/monitor` } } : null;
}
