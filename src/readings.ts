/**
 * The user counts the latest scan read again, and what each of those extensions had at the reading before:
 * what the home page's "Moved" line compares (src/today.ts). Kept apart from today.ts, which the pages
 * import, because this one reads the store's files.
 */
import { csvRows } from "./full";
import { COLS } from "./backfill";
import type { Store } from "./store";

const C = Object.fromEntries(COLS.map((k, i) => [k, i])) as Record<(typeof COLS)[number], number>;

/**
 * The user counts the latest scan read (runs/<day>/refresh.csv), and for each of those extensions the
 * count it had at the reading before, from the backfill and the earlier re-reads.
 */
export async function readings(st: Store, day: string): Promise<{ now: Map<string, number>; before: Map<string, number> }> {
  const now = new Map<string, number>();
  let head = true;
  for (const r of csvRows((await st.getText(`runs/${day}/refresh.csv`)) ?? "")) {
    if (head) { head = false; continue; }
    if (r.length > C.read && r[C.users] !== "" && r[C.read] === day) now.set(r[0], Number(r[C.users]));
  }
  const best = new Map<string, { read: string; users: number }>();
  const files = (await st.list("backfill/")).filter((k) => /^backfill\/items-[a-p]\.csv$/.test(k));
  files.push(...(await st.list("runs/")).filter((k) => /^runs\/\d{4}-\d\d-\d\d\/refresh\.csv$/.test(k) && k < `runs/${day}/`).sort());
  for (const k of files) {
    head = true;
    for (const r of csvRows((await st.getText(k)) ?? "")) {
      if (head) { head = false; continue; }
      if (r.length <= C.read || !now.has(r[0]) || r[C.users] === "" || r[C.read] >= day) continue;
      const was = best.get(r[0]);
      if (!was || was.read <= r[C.read]) best.set(r[0], { read: r[C.read], users: Number(r[C.users]) });
    }
  }
  return { now, before: new Map([...best].map(([id, v]) => [id, v.users])) };
}
