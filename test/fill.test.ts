import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ITEMS_SCHEMA, upsertSql } from "../src/backfill";
import type { DetailLine } from "../src/pipeline";
import { again, detailsSql, isFinal, reason, SCHEMA, usersSql } from "../scripts/d1";
import { keptAt, missing, plan, takeDetails } from "../scripts/fill";

const TOOBIG = new Error("bunx wrangler d1 execute failed:\n\x1b[31m✘ \x1b[41;31m[\x1b[41;97mERROR\x1b[41;31m]\x1b[0m \x1b[1mstatement too long: SQLITE_TOOBIG\x1b[0m\n\nStarting import...");
const BUSY = new Error("bunx wrangler d1 execute failed:\n✘ [ERROR] Currently processing a long-running import.");

test("a passing trouble is tried again, one that would come back is not", async () => {
  const run = async (...fails: Error[]) => {
    let n = 0;
    const waited: number[] = [];
    const end = await again(async () => { const e = fails[n++]; if (e) throw e; return "saved"; }, [1, 2, 3], async (ms) => { waited.push(Number(ms)); }).catch((e) => reason(e));
    return { end, n, waited };
  };
  expect(await run(BUSY, BUSY)).toEqual({ end: "saved", n: 3, waited: [1, 2] });
  expect(await run(BUSY, BUSY, BUSY, BUSY)).toMatchObject({ end: "Currently processing a long-running import", n: 4 });
  expect(await run(TOOBIG)).toEqual({ end: "statement too long: SQLITE_TOOBIG", n: 1, waited: [] });
  expect([isFinal(TOOBIG), isFinal(BUSY), isFinal(new Error("fetch failed"))]).toEqual([true, false, false]);
});

test("the missing days are those of the last week, not before the first there is", () => {
  expect(missing(["2026-12-20", "2026-12-24", "2026-12-26"], "2026-12-27")).toEqual(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-25", "2026-12-27"]);
  expect(missing(["2026-12-25", "2026-12-26"], "2026-12-26")).toEqual([]);
  expect(missing([], "2026-12-26")).toEqual([]);
});

test("the pages of a day are taken from the bucket; only a day that has none goes on without them", async () => {
  const data = await mkdtemp(join(tmpdir(), "fill-")), day = "2026-12-26", dir = join(data, "runs", day);
  await mkdir(dir, { recursive: true });
  const get = async (cmd: string[]) => { expect(cmd).toContain(keptAt(day)); await Bun.write(cmd[cmd.indexOf("--file") + 1], Bun.gzipSync(Buffer.from('{"id":"x"}'))); return ""; };
  expect(await takeDetails(data, day, get)).toBe(true);
  expect(await Bun.file(join(dir, "details.jsonl")).text()).toBe('{"id":"x"}');
  expect(await Bun.file(join(dir, "details.jsonl.gz")).exists()).toBe(false);
  expect(await takeDetails(data, day, async () => { throw new Error("[ERROR] The specified key does not exist."); })).toBe(false);
  expect(takeDetails(data, day, async () => { throw new Error("[ERROR] Authentication error"); })).rejects.toThrow("Authentication");
});

test("a day copied late, with the later ones again as planned, leaves what the right order leaves", () => {
  const id = "a".repeat(32), other = "b".repeat(32);
  const line = (x: Partial<DetailLine>) => ({ id, version: "1", size: null, langs: 1, mv: 3, perms: ["storage"], hosts: [], optional: [], related: [], minChrome: null, support: null, privacy: null, iap: null, rating: 4, ratings: 5, pubName: "T", name: "Name", summary: "S", ...x }) as DetailLine;
  const DAYS = {
    "2026-12-24": { users: 10, more: line({}) },
    "2026-12-25": { users: 12, more: line({ ratings: 6, version: "2" }) },
    "2026-12-26": { users: 10, more: line({ version: "3" }) },
  };
  const after = (...order: (keyof typeof DAYS)[]) => {
    const d = new Database(":memory:");
    d.run(SCHEMA + ITEMS_SCHEMA);
    for (const day of order) {
      const { users, more } = DAYS[day];
      d.run([...usersSql(day, new Map([[id, users], [other, 7]])), ...detailsSql(day, [more]), ...upsertSql([[id, more.name, users, more.rating, more.ratings, "c", "2020-01-01", "", "", "", more.summary, day]])].join("\n"));
    }
    const all = (q: string) => d.query(q).all();
    return { users: all("SELECT day, users FROM users WHERE id LIKE 'a%' ORDER BY day"), ratings: all("SELECT day, ratings FROM ratings ORDER BY day"), item: all("SELECT users, ratings, read FROM items"), details: all("SELECT version, read FROM details"), others: all("SELECT DISTINCT users FROM users WHERE id LIKE 'b%'") };
  };
  const right = after("2026-12-24", "2026-12-25", "2026-12-26");
  expect(right.users).toEqual([{ day: "2026-12-24", users: 10 }, { day: "2026-12-25", users: 12 }, { day: "2026-12-26", users: 10 }]);
  const all = Object.keys(DAYS) as (keyof typeof DAYS)[], again = plan(["2026-12-25"], [...all, ".DS_Store"]) as typeof all;
  expect(again).toEqual(["2026-12-25", "2026-12-26"]);
  expect(after("2026-12-24", "2026-12-26", ...again)).toEqual(right);
  expect(after("2026-12-24", "2026-12-26", ...again, ...again)).toEqual(right);
});
