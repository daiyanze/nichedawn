import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { leave, rowOf } from "../scripts/ran";
import type { Db } from "../src/items";
import type { AdminPipeline } from "../src/me";
import { dueDay, freshOf, RUNS_SCHEMA, RUNS_SQL, scansOf, type RunRow, type StepRow } from "../src/runs";
import { site } from "./help/site";

const at = (s: string) => Date.parse(`${s}+09:00`), MIN = 60_000;
const row = (over: Partial<RunRow> & { id: string }): RunRow => ({ job: "scan", started: 0, ended: 0, how: "schedule", ok: 1, said: null, facts: "{}", steps: "[]", ...over });

describe("what a run writes down", () => {
  const step = (name: string, a: number, b: number, conclusion: string | null = "success") => ({ name, conclusion, started_at: new Date(a * 1000).toISOString(), completed_at: new Date(b * 1000).toISOString() });
  const gh = { started_at: new Date(0).toISOString(), steps: [step("Set up job", 0, 2), step("Run actions/checkout@v4", 2, 3), step("Scan", 3, 100), step("Save to D1", 100, 110), step("Skipped one", 110, 110, "skipped"), step("Write down this run", 110, 111, null)] };
  test("GitHub's own steps are left out, and the scan's parts stand for the scan", () => {
    const r = rowOf(gh, { steps: [["terms", 5000, 9000]], facts: { new: 3 } }, "success", 120_000);
    expect(r.steps).toEqual([["terms", 5000, 9000], ["Save to D1", 100_000, 110_000]]);
    expect([r.ok, r.said, r.started, r.ended, r.facts.new]).toEqual([1, null, 0, 120_000, 3]);
    expect(rowOf(gh, {}, "success", 0).steps.map((s) => s[0])).toEqual(["Scan", "Save to D1"]);
  });
  test("a run that failed says why: its problems, its error, or the step it stopped at", () => {
    const broke = { ...gh, steps: [...gh.steps, step("Health", 110, 111, "failure")] };
    expect(rowOf(broke, { facts: { problems: ["no new extensions"] }, error: "x" }, "failure", 1).said).toBe("no new extensions");
    expect(rowOf(broke, { error: "HTTP 500" }, "failure", 1).said).toBe("HTTP 500");
    expect(rowOf(broke, {}, "failure", 1).said).toBe("Stopped at: Health");
    expect(rowOf(gh, {}, "cancelled", 1).said).toBe("Cancelled");
  });
  test("what a job leaves adds up", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "ran-")), "f.json");
    await leave({ facts: { ids: 1 }, steps: [["a", 1, 2]] }, path);
    await leave({ facts: { new: 2 }, error: "e" }, path);
    expect(JSON.parse(await Bun.file(path).text())).toEqual({ facts: { ids: 1, new: 2 }, steps: [["a", 1, 2]], error: "e" });
  });
});

describe("the steps of a scan", () => {
  const steps = (reread: number): StepRow[] => [["sentinels", 0, 500], ["start", 500, 1000], ["sitemap", 1000, 9000], ["diff", 9000, 9500], ["refresh", 10_000, 10_000 + reread * MIN], ["Save to D1", 9e6, 9e6 + 1000]];
  const scan = (id: string, reread: number, ok = 1) => row({ id, ok, steps: JSON.stringify(steps(reread)) });
  test("small steps are put together, beside what the other good runs took", () => {
    const [now] = scansOf([scan("a", 60), scan("b", 20), scan("c", 22), scan("d", 1, 0), row({ id: "e", job: "firefox" })]);
    expect(now.steps.map((s) => s.id)).toEqual(["check", "list", "reread", "d1"]);
    expect(now.steps[1]).toMatchObject({ start: 500, end: 9500, usual: 9000, slow: false });
    expect(now.steps[2]).toMatchObject({ usual: 20 * MIN, slow: true });
  });
  test("twice nearly nothing is not slow, and the first scan has nothing to compare with", () => {
    const quick = row({ id: "a", steps: JSON.stringify([["sentinels", 0, 9000]]) }), usual = row({ id: "b", steps: JSON.stringify([["sentinels", 0, 500]]) });
    expect(scansOf([quick, usual])[0].steps[0].slow).toBe(false);
    expect(scansOf([scan("a", 5)])[0].steps[0].usual).toBeNull();
    expect(scansOf([row({ id: "x", steps: "not json" })])).toEqual([]);
  });
});

describe("how fresh the data is", () => {
  test("a day is due once its run should be done, the backup by its Sunday", () => {
    expect(dueDay("scan", at("2026-12-22T07:00"))).toBe("2026-12-21");
    expect(dueDay("scan", at("2026-12-22T08:00"))).toBe("2026-12-22");
    expect(dueDay("backup", at("2026-12-22T12:00"))).toBe("2026-12-20");
    expect(dueDay("backup", at("2026-12-20T05:00"))).toBe("2026-12-13");
    expect(dueDay("backup", at("2026-12-20T06:30"))).toBe("2026-12-20");
  });
  test("what is behind comes first, with why", () => {
    const now = at("2026-12-22T16:00"), end = (s: string) => ({ started: at(s), ended: at(s) + 1 });
    const f = freshOf([
      row({ id: "4", ...end("2026-12-22T15:00"), facts: '{"day":"2026-12-22","reread":5}' }),
      row({ id: "3", job: "deploy", ...end("2026-12-22T08:10"), facts: '{"day":"2026-12-22"}' }),
      row({ id: "2", job: "firefox", ok: 0, said: "Stopped at: x", ...end("2026-12-22T07:30") }),
      row({ id: "1", job: "firefox", ...end("2026-12-21T07:30"), facts: '{"open":66}' }),
    ], [{ day: "2026-12-22", ids: 9, new: 2, gone: 1 }], "2026-12-21", now);
    expect(f.map((x) => [x.id, x.behind])).toEqual([["firefox", 1], ["site", 0], ["backup", null], ["list", 0], ["details", 0]]);
    expect(f[0]).toMatchObject({ failed: "Stopped at: x", facts: { open: 66 } });
    expect(f[1].newer).toBe(true);
  });
});

test("updates by a push do not crowd out the rest", () => {
  const d = new Database(":memory:");
  d.exec(RUNS_SCHEMA);
  const put = (id: string, job: string, started: number, how: string, ok = 1) => d.query("INSERT INTO runs (id, job, started, how, ok) VALUES (?, ?, ?, ?, ?)").run(id, job, started, how, ok);
  for (let i = 1; i <= 20; i++) put(`p${i}`, "deploy", i, "push", i === 3 ? 0 : 1);
  put("scan", "scan", 2, "schedule");
  put("daily", "deploy", 1, "schedule");
  expect((d.query(RUNS_SQL).all(0) as RunRow[]).map((r) => r.id)).toEqual(["p20", "p19", "p18", "p17", "p16", "p3", "scan", "daily"]);
});

describe("the page's answers", () => {
  const scanDb = () => {
    const d = new Database(":memory:");
    d.exec(`${RUNS_SCHEMA} CREATE TABLE days (day TEXT, ids INT, new INT, gone INT); INSERT INTO days VALUES ('2026-12-21', 8, 1, 0), ('2026-12-22', 9, 2, 1);`);
    d.query("INSERT INTO runs (id, job, started, ended, how, ok, facts, steps) VALUES ('1', 'scan', ?, ?, 'schedule', 1, '{\"new\":2}', '[]')").run(Date.now() - 5000, Date.now());
    return { prepare: (sql: string) => ({ bind: (...v: unknown[]) => ({ all: async () => ({ results: d.query(sql).all(...(v as string[])) }) }) }) } as unknown as Db;
  };
  const start = async (over = {}) => {
    const s = site({ DB: scanDb(), ...over }), boss = s.browser(), asked: { url: string; key: string | null; body: string }[] = [], before = globalThis.fetch;
    await boss.byCode("boss@x.test");
    let status = 204;
    globalThis.fetch = (async (i: RequestInfo | URL, init?: RequestInit) => {
      if (!String(i).endsWith("/dispatches")) return before(i, init);
      asked.push({ url: String(i), key: new Headers(init?.headers).get("Authorization"), body: String(init?.body) });
      return new Response(status === 204 ? null : "no", { status });
    }) as typeof fetch;
    return { s, boss, asked, answer: (n: number) => { status = n; } };
  };

  test("days oldest first, runs newest first; tables that are not there yet are empty", async () => {
    const p = await (await start()).boss.json<AdminPipeline>("/api/admin/pipeline");
    expect(p.days.map((d) => d.day)).toEqual(["2026-12-21", "2026-12-22"]);
    expect([p.runs.length, p.runs[0].facts.new, p.canRun]).toEqual([1, 2, false]);
    expect(p.fresh.find((f) => f.id === "firefox")?.day).toBeNull();
  });
  test("a button starts the job once, and it is written down", async () => {
    const { s, boss, asked } = await start({ RUN_JOBS_TOKEN: "ght" });
    expect((await boss.json<AdminPipeline>("/api/admin/pipeline")).canRun).toBe(true);
    expect((await boss.ask("/api/admin/run", { body: { job: "firefox" } })).status).toBe(200);
    expect(asked).toEqual([{ url: "https://api.github.com/repos/daiyanze/nichedawn/actions/workflows/firefox.yml/dispatches", key: "Bearer ght", body: '{"ref":"main"}' }]);
    expect((await boss.ask("/api/admin/run", { body: { job: "firefox" } })).status).toBe(429);
    expect(asked).toHaveLength(1);
    expect(s.rows("SELECT what, target FROM admin_log")).toEqual([{ what: "run", target: "firefox" }]);
  });
  test("no key, an unknown job, a refusal and a stranger start nothing", async () => {
    expect((await (await start()).boss.ask("/api/admin/run", { body: { job: "scan" } })).status).toBe(400);
    const { s, boss, answer, asked } = await start({ RUN_JOBS_TOKEN: "ght" }), ann = s.browser();
    await ann.byCode("ann@x.test");
    expect((await ann.ask("/api/admin/run", { body: { job: "scan" } })).status).toBe(403);
    expect((await boss.ask("/api/admin/run", { body: { job: "scan" }, headers: { Origin: "https://evil.test" } })).status).toBe(403);
    expect((await boss.ask("/api/admin/run", { body: { job: "toString" } })).status).toBe(400);
    expect(asked).toHaveLength(0);
    answer(403);
    expect(await boss.json("/api/admin/run", { body: { job: "scan" } })).toEqual({ error: "GitHub refused the key." });
    expect(s.rows("SELECT * FROM admin_log")).toHaveLength(0);
  });
});
