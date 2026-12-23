import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import type { Db } from "../src/items";
import type { AdminHome } from "../src/me";
import { RUNS_SCHEMA } from "../src/runs";
import { tokyoDay } from "../src/watch";
import { site } from "./help/site";

const NOW = Date.now(), TODAY = tokyoDay(NOW), midnight = Date.parse(`${TODAY}T00:00:00+09:00`);
function scanDb() {
  const d = new Database(":memory:");
  d.exec(`${RUNS_SCHEMA} CREATE TABLE days (day TEXT, ids INT, new INT, gone INT); INSERT INTO days VALUES ('${TODAY}', 9, 2, 1);`);
  const put = (id: string, started: number) => d.query("INSERT INTO runs (id, job, started, ended, how, ok, facts, steps) VALUES (?, 'scan', ?, ?, 'schedule', 1, '{}', '[]')").run(id, started, started + 1);
  put("yesterday", midnight - 1000);
  put("today", midnight + 1);
  return { prepare: (sql: string) => ({ bind: (...v: unknown[]) => ({ all: async () => ({ results: d.query(sql).all(...(v as string[])) }) }) }) } as unknown as Db;
}

test("the overview: today's runs only, what is behind, who stands out, and the people", async () => {
  const s = site({ DB: scanDb() }), boss = s.browser(), ann = s.browser();
  await boss.byCode("boss@x.test");
  await ann.byCode("ann@x.test");
  await ann.ask("/data/today.json");
  await s.settle();
  const day = new Date(NOW).toISOString().slice(0, 10);
  s.rows(`UPDATE uses SET web = 5000, token = 3 WHERE day = '${day}'`);
  const h = await boss.json<AdminHome>("/api/admin/home");
  expect(h.day).toBe(TODAY);
  expect(h.today.map((r) => r.id)).toEqual(["today"]);
  expect(h.fresh.find((f) => f.id === "list")?.behind).toBe(0);
  // nothing of the comparison, the details, the site or a backup has been written down yet
  expect(h.waiting).toEqual({ pipeline: 4, monitor: 0, users: 1, requests: 0, wins: 0, sponsors: 0, pro: 0 });
  expect(h.people).toMatchObject({ all: 2, odd: 1, week: 1, token: 1 });
  expect([h.people.days.length, h.people.days.at(-1)!.n]).toEqual([14, 2]);
  expect((await ann.ask("/api/admin/home")).status).toBe(403);
});
