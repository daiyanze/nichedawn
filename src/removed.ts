/**
 * Extensions taken off the site because their publisher asked: the table `removed` of the scan's database. The admin page
 * writes it (requests.ts) and the entry is gone from D1 at once; `bun run d1` deletes what a later scan would put back, and
 * `bun run removed` carries the list to the scan and takes the entry out of the files already written.
 */
import { missingTable, type Db } from "./items";

export const REMOVED_SCHEMA = "CREATE TABLE IF NOT EXISTS removed (id TEXT PRIMARY KEY, name TEXT, at INTEGER, kept TEXT);";
/** Every table with rows about one extension, by its id. */
export const REMOVED_FROM = ["items", "items_gone", "icons", "users", "new_items", "gaps", "details", "changes", "ratings", "iap", "rising"] as const;

export interface Removed { id: string; name: string }

const all = async <T>(db: Db, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;
/** A table the scan has not made yet holds nothing. */
const maybe = async <T>(q: Promise<T[]>): Promise<T[]> => { try { return await q; } catch (e) { if (missingTable(e)) return []; throw e; } };

/** Takes an extension off the site. Its rows are kept beside the list for a while, so a slip can be undone. Doing it twice changes nothing. */
export async function takeOut(db: Db, x: Removed, now = Date.now()): Promise<void> {
  await all(db, REMOVED_SCHEMA);
  const kept: Record<string, unknown[]> = {};
  for (const t of REMOVED_FROM) kept[t] = await maybe(all(db, `SELECT * FROM ${t} WHERE id = ?`, x.id));
  // written down before anything is deleted: a stop half way loses nothing, and the next try finishes it
  await all(db, "INSERT INTO removed (id, name, at, kept) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING", x.id, x.name, now, JSON.stringify(kept));
  for (const t of REMOVED_FROM) await maybe(all(db, `DELETE FROM ${t} WHERE id = ?`, x.id));
}

/** Puts it back, with the rows kept when it was taken out if they are still there; without them the next scans read it again. */
export async function putBack(db: Db, id: string): Promise<void> {
  const [r] = await maybe(all<{ kept: string | null }>(db, "SELECT kept FROM removed WHERE id = ?", id));
  if (!r) return;
  for (const [t, rows] of Object.entries(JSON.parse(r.kept ?? "{}") as Record<string, Record<string, unknown>[]>)) {
    if (!(REMOVED_FROM as readonly string[]).includes(t)) continue;
    for (const row of rows) {
      const cols = Object.keys(row).filter((c) => /^\w+$/.test(c));
      await all(db, `INSERT OR IGNORE INTO ${t} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`, ...cols.map((c) => row[c]));
    }
  }
  await all(db, "DELETE FROM removed WHERE id = ?", id);
}

/** Taken off the site at its publisher's wish: nothing here may show it again. */
export const isRemoved = async (db: Db, id: string) => (await maybe(all(db, "SELECT 1 FROM removed WHERE id = ?", id))).length > 0;

/** Once a day: the rows kept for an undo go for good. */
export const dropKept = (db: Db, before: number) => maybe(all(db, "UPDATE removed SET kept = NULL WHERE at < ? AND kept IS NOT NULL", before));

// ---------------------------------------------------------------- the files the scan wrote

/** A name as the scan's files carry it: whole, or cut at 80 (day.json) or 50 letters (the leader, the examples). */
const cuts = (list: Removed[]) => new Set(list.filter((x) => x.name).flatMap((x) => [x.name, x.name.slice(0, 80), x.name.slice(0, 50)]));

/** "Name (1290, 6d)", as the scan writes a leader or an example. */
const isNamed = (s: string, names: Set<string>) => names.has(s) || names.has(s.replace(/ \([\d.]+, [\w.-]+\)$/, ""));

function scrubJson(v: unknown, ids: Set<string>, names: Set<string>): unknown {
  if (Array.isArray(v)) return v.filter((x) => !(typeof x === "string" ? ids.has(x) : isAbout(x, ids, names))).map((x) => scrubJson(x, ids, names));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).filter(([k]) => !ids.has(k)).map(([k, x]) => [k, isAbout(x, ids, names) ? null : k === "leader" && typeof x === "string" && isNamed(x, names) ? "" : scrubJson(x, ids, names)]));
  return v;
}
/** A record of a removed extension: by its id, or by its name where the file keeps no id. */
const isAbout = (x: unknown, ids: Set<string>, names: Set<string>) => {
  if (!x || typeof x !== "object" || Array.isArray(x)) return false;
  const { id, name } = x as { id?: unknown; name?: unknown };
  return id === undefined ? typeof name === "string" && names.has(name) : typeof id === "string" && ids.has(id);
};

/** One of the scan's files without the removed extensions; null when it says nothing about them. */
export function scrub(file: string, text: string, list: Removed[], csv: { parse(t: string): string[][]; write(r: unknown[][]): string }): string | null {
  const ids = new Set(list.map((x) => x.id)), names = cuts(list);
  const told = [...ids].some((i) => text.includes(i)) || [...names].some((n) => text.includes(n) || text.includes(JSON.stringify(n).slice(1, -1)) || text.includes(n.replaceAll('"', '""')));
  if (!told) return null;
  let out: string;
  if (file.endsWith(".json")) out = JSON.stringify(scrubJson(JSON.parse(text), ids, names));
  else if (file.endsWith(".csv")) {
    const [head = [], ...rows] = csv.parse(text), leader = head.indexOf("leader"), examples = head.indexOf("top_new_examples");
    const kept = rows.filter((r) => !ids.has(r[0]));
    let changed = kept.length !== rows.length;
    for (const r of kept) {
      if (leader >= 0 && isNamed(r[leader] ?? "", names)) { r[leader] = ""; changed = true; }
      if (examples >= 0 && r[examples]) { const was = r[examples]; r[examples] = was.split(" | ").filter((s) => !isNamed(s, names)).join(" | "); changed ||= r[examples] !== was; }
    }
    if (!changed) return null;
    out = csv.write([head, ...kept]);
  } else {
    // one line for each extension or keyword; the Markdown summary names a leader in its last column
    out = text.split("\n").filter((l) => ![...ids].some((i) => l.includes(i)) && !(file.endsWith(".md") && l.startsWith("|") && isNamed(l.split(" | ").at(-1)!.replace(/ \|$/, ""), names))).join("\n");
  }
  return out === text ? null : out;
}
