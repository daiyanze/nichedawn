/**
 * A few extensions side by side, for /app/compare: what the Worker answers for /api/compare?ids=a,b,c. Everything comes from the
 * tables the daily scan fills, as on an extension's own page (items.ts). With a single id the answer has extensions like it as
 * well, to pick the others from; that is not a comparison yet and not counted as one (features.ts).
 */
import { change, type Change, type Reading } from "./change";
import { detailsOf, goneOf, iapOf, ItemError, latestOf, maybe, similarOf, type Db, type DetailsRow, type ItemDetails, type ItemHit, type ItemRow } from "./items";

/** At most this many side by side. */
export const COMPARE_MAX = 5;
/** The readings of the charts go back this many days. */
export const COMPARE_DAYS = 365;
/** Extensions offered to pick from. */
export const OFFERS = 8;

export interface Compared {
  id: string;
  item: Omit<ItemRow, "id">;
  latest: Reading | null;
  gone: string | null;
  week: Change | null;
  month: Change | null;
  /** ratings gained in a month (the counts are in `users`, as change() has them) */
  rated: Change | null;
  /** oldest first */
  history: Reading[];
  details: ItemDetails | null;
  /** as on ItemPage: true, false (not declared, which is not "free") or null (not read yet) */
  iap: boolean | null;
}
export interface Comparison {
  /** in the order asked */
  items: Compared[];
  /** ids the scan has not read */
  missing: string[];
  /** only when one was asked for */
  similar: ItemHit[];
}

/** The ids in an address, each once: ?ids=a,b,c. What is no id is dropped, and so is what is over the most. */
export const compareIds = (list: string): string[] => [...new Set(list.split(",").map((x) => x.trim()).filter((x) => /^[a-p]{32}$/.test(x)))].slice(0, COMPARE_MAX);

const all = async <T>(db: Db, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;

export async function compare(db: Db, list: string, today = new Date().toISOString().slice(0, 10)): Promise<Comparison> {
  const ids = compareIds(list);
  if (!ids.length) throw new ItemError("Give the ids of the extensions to compare.");
  const some = `IN (${ids.map((_, i) => `?${i + 1}`).join(",")})`, since = new Date(Date.parse(today) - COMPARE_DAYS * 864e5).toISOString().slice(0, 10);
  const [items, users, gone, details, ratings, iap] = await Promise.all([
    all<ItemRow>(db, `SELECT * FROM items WHERE id ${some}`, ...ids),
    all<Reading & { id: string }>(db, `SELECT id, day, users FROM users WHERE id ${some} AND users IS NOT NULL AND day >= ?${ids.length + 1} ORDER BY day`, ...ids, since),
    all<{ id: string; day: string }>(db, `SELECT id, day FROM items_gone WHERE id ${some}`, ...ids),
    maybe(all<DetailsRow & { id: string }>(db, `SELECT * FROM details WHERE id ${some}`, ...ids)),
    maybe(all<{ id: string; day: string; ratings: number }>(db, `SELECT id, day, ratings FROM ratings WHERE id ${some} ORDER BY day`, ...ids)),
    maybe(all<{ id: string; iap: number }>(db, `SELECT id, iap FROM iap WHERE id ${some}`, ...ids)),
  ]);
  const of = <T extends { id: string }>(rows: T[], id: string) => rows.filter((r) => r.id === id);
  const out: Compared[] = [];
  for (const id of ids) {
    const row = items.find((x) => x.id === id);
    if (!row) continue;
    const history = of(users, id).map(({ day, users }) => ({ day, users })), [d] = of(details, id), { id: _, ...item } = row;
    out.push({
      id, item, latest: latestOf(row, history[history.length - 1]), gone: goneOf(row, of(gone, id)[0]), week: change(history, 7), month: change(history, 30),
      rated: change(of(ratings, id).map((r) => ({ day: r.day, users: r.ratings })), 30), history, details: d ? detailsOf(d) : null, iap: iapOf(of(iap, id)[0]),
    });
  }
  return { items: out, missing: ids.filter((id) => !items.some((x) => x.id === id)), similar: ids.length === 1 && items[0] ? (await similarOf(db, items[0])).slice(0, OFFERS) : [] };
}
