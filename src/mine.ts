/**
 * My extensions: the ones a person put on their list, each beside the extensions launched in the same days. Anybody can put
 * any extension there, so nothing says that it is theirs. The scan reads them every day (MINE_SQL, scripts/followed.ts).
 *
 * The comparison is with what launched within MINE.near days of it and is still in the store. The store shows no count for
 * some, most of them just launched: those are told apart and left out, rather than taken as having no users.
 */
import type { Caller } from "./account";
import type { AccountsDb, AuthEnv } from "./auth";
import { MINE, SCAN } from "./config";
import { change, goneOf, idIn, latestOf, missingTable, type Db, type ItemRow, type Reading } from "./items";
import { cleanWords, ListingError } from "./listing";
import type { Cohort, MineItem, MinePage } from "./me";
import { isRemoved } from "./removed";
import { asPro, holdsOf, rulesOf, unlimited } from "./rules";
import type { StorePage } from "./storepage";

const DAY = 86400_000;
const all = async <T>(db: Db | AccountsDb, sql: string, ...v: unknown[]) => (await (db as Db).prepare(sql).bind(...v).all<T>()).results;
const dayAt = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** For the scan: each once, the ones added last first when there are too many. Not those of a banned account. */
export const MINE_SQL = `SELECT m.item FROM mine m JOIN user u ON u.id = m.user_id WHERE coalesce(u.banned, 0) = 0 GROUP BY m.item ORDER BY max(m.at) DESC LIMIT ${SCAN.maxMine}`;

/** How many a person can have on the list, and how many with Pro: set at /app/admin/limits. */
export async function mostOf(env: AuthEnv, c: Pick<Caller, "pro" | "trial" | "person" | "held">, now: number): Promise<{ most: number; pro: number }> {
  const { member, pro } = holdsOf((await rulesOf(env, now)).rules);
  return { most: asPro(c) || unlimited(c) ? pro : member, pro };
}

/** What the counts of a group say: `rows` are [users, how many have that many], null for no count shown. */
export function standing(rows: { users: number | null; n: number }[], users: number | null): Omit<Cohort, "from" | "to" | "category"> {
  const counted = rows.filter((r): r is { users: number; n: number } => r.users !== null && r.n > 0).sort((a, b) => a.users - b.users);
  const sum = (a: { n: number }[]) => a.reduce((s, r) => s + r.n, 0), n = sum(counted), uncounted = sum(rows) - n;
  const at = (share: number) => { let left = Math.ceil(n * share); for (const r of counted) if ((left -= r.n) <= 0) return r.users; return 0; };
  if (n < MINE.enough) return { n, uncounted, below: null, median: null, top: null };
  return { n, uncounted, below: users === null ? null : Math.floor((100 * sum(counted.filter((r) => r.users < users))) / n), median: at(0.5), top: at(0.9) };
}

/** The extensions launched around the same day. In its first days the window is as short as its age, so that none had more time on one side only. */
async function cohort(db: Db, x: ItemRow, users: number | null, now: number): Promise<Cohort | null> {
  const born = x.created ? Date.parse(x.created) : NaN;
  if (Number.isNaN(born)) return null;
  const near = Math.max(0, Math.min(MINE.near, Math.floor((now - born) / DAY))), from = dayAt(born - near * DAY), to = dayAt(born + near * DAY);
  const rows = await all<{ users: number | null; n: number; c: number }>(db, `SELECT users, count(*) AS n, coalesce(sum(category = ?1), 0) AS c FROM items
    WHERE created BETWEEN ?2 AND ?3 AND id <> ?4 AND NOT EXISTS (SELECT 1 FROM items_gone g WHERE g.id = items.id AND g.day >= items.read) GROUP BY users`, x.category, from, to, x.id);
  const inCat = x.category ? standing(rows.map((r) => ({ users: r.users, n: r.c })), users) : null;
  return { from, to, ...standing(rows, users), category: inCat && inCat.below !== null ? { n: inCat.n, below: inCat.below } : null };
}

type Row = { item: string; term: string; name: string };

export async function minePage(env: AuthEnv & { DB?: Db }, c: Caller, now = Date.now()): Promise<MinePage> {
  const db = env.DB, { most, pro } = await mostOf(env, c, now);
  const [rows, wins] = await Promise.all([
    all<Row>(env.ACCOUNTS!, "SELECT item, term, name FROM mine WHERE user_id = ? ORDER BY at, item", c.person.id),
    all<{ item: string; state: "open" | "shown" }>(env.ACCOUNTS!, "SELECT item, state FROM wins WHERE user_id = ? AND state IN ('open', 'shown')", c.person.id),
  ]);
  const one = async (r: Row, i: number): Promise<MineItem> => {
    const base: MineItem = { id: r.item, name: r.name, term: r.term, over: i >= most, win: wins.find((w) => w.item === r.item)?.state ?? null, facts: null };
    if (base.over || !db) return base;
    const [[x], history, [gone]] = await Promise.all([
      all<ItemRow>(db, "SELECT * FROM items WHERE id = ?", r.item),
      all<Reading>(db, "SELECT day, users FROM users WHERE id = ? AND users IS NOT NULL ORDER BY day", r.item),
      all<{ day: string }>(db, "SELECT day FROM items_gone WHERE id = ?", r.item),
    ]);
    if (!x) return base;
    const latest = latestOf(x, history.at(-1)), left = goneOf(x, gone);
    return { ...base, name: x.name, facts: {
      category: x.category, launched: x.created, read: x.read, history, latest, week: change(history, 7), gone: left,
      // one that left stopped counting, while the others went on
      cohort: left ? null : await cohort(db, x, latest?.users ?? null, now),
    } };
  };
  return { list: await Promise.all(rows.map(one)), most, pro };
}

/** Puts one on the list. One the scan has not read yet is looked up in the store, so that a slip of the pen is not kept. */
export async function addMine(env: AuthEnv & { DB?: Db }, c: Caller, b: Record<string, unknown>, page: StorePage, now = Date.now()): Promise<void> {
  const id = idIn(typeof b.item === "string" ? b.item : ""), db = env.ACCOUNTS!;
  if (!id) throw new ListingError(400, "That is not the address of an extension in the Chrome Web Store.");
  if (!env.DB) throw new ListingError(503, "The extension database is not connected.");
  const term = b.term ? cleanWords(b.term).term : "", { most, pro } = await mostOf(env, c, now);
  const had = await all<{ item: string }>(db, "SELECT item FROM mine WHERE user_id = ?", c.person.id), again = had.some((x) => x.item === id);
  const full = () => new ListingError(409, most < pro ? `Your list holds ${most}. With Pro it holds ${pro}.` : `Your list holds ${most} at most.`);
  if (!again && had.length >= most) throw full();
  if (await isRemoved(env.DB, id)) throw new ListingError(404, "Its publisher had it taken off this site.");
  let name = (await known(env.DB, id))?.name;
  if (!name) {
    const live = await page(id);
    if (live === "busy") throw new ListingError(503, "The scan has not read it yet, and the store does not answer at the moment. Try again in half an hour.");
    if (!live) throw new ListingError(404, "The store has no such extension.");
    name = live.name ?? id;
  }
  // counted in the same statement, so two at once cannot pass the limit
  const put = await all(db, `INSERT INTO mine (user_id, item, term, name, at) SELECT ?1, ?2, ?3, ?4, ?5 WHERE ?6 OR (SELECT count(*) FROM mine WHERE user_id = ?1) < ?7
    ON CONFLICT (user_id, item) DO UPDATE SET term = excluded.term, name = excluded.name RETURNING item`, c.person.id, id, term, name, now, again ? 1 : 0, most);
  if (!put.length) throw full();
}

export async function dropMine(db: AccountsDb, user: string, id: unknown): Promise<void> {
  await all(db, "DELETE FROM mine WHERE user_id = ? AND item = ?", user, String(id ?? ""));
  await all(db, "DELETE FROM mine_alike WHERE user_id = ? AND item = ?", user, String(id ?? ""));
}

async function known(db: Db, id: string): Promise<{ name: string } | undefined> {
  try {
    return (await all<{ name: string }>(db, "SELECT name FROM items WHERE id = ?", id))[0];
  } catch (e) {
    if (missingTable(e)) return undefined;
    throw e;
  }
}
