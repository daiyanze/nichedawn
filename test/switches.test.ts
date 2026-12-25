// The main switch of each feature: through the Worker's own fetch, and over the texts of the site as they stand in the repository.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { agentMarkdown } from "../src/agent";
import { FEATURES, pageFeatures, TOOL_OF } from "../src/features";
import type { Db } from "../src/items";
import type { AdminLimits, Feature, Limits, Me, Rules } from "../src/me";
import { landingZh } from "../src/landing";
import { bySwitch, homeOf, sitemapWithout, stoppedHref, stoppedPath, withoutLinks } from "../src/switches";
import { touches } from "../web/lib/touches";
import { site } from "./help/site";

const LIST = "/api/admin/limits";
const rules = (off?: Feature[], on = true): Rules => ({ on, features: Object.fromEntries(FEATURES.map((f) => [f, { visitor: null, member: null, pro: null } as Limits])) as Rules["features"], ...(off && { off }) });
async function start(off: Feature[], on = true, DB?: Db) {
  const s = site({ LOGIN: "try", DB }), boss = s.browser(), ann = s.browser();
  await boss.byCode("boss@x.test");
  await ann.byCode("ann@x.test");
  const save = async (r: Rules) => expect((await boss.ask(LIST, { body: r })).status).toBe(200);
  await save(rules(off, on));
  const tools = async () => ((await ann.json("/mcp", { body: { jsonrpc: "2.0", id: 1, method: "tools/list" } })) as { result: { tools: { name: string; description: string }[] } }).result.tools;
  return { s, boss, ann, out: s.browser(), save, tools };
}
/** One address that each feature answers, where a site without a scan has an answer. */
const ASKED: Partial<Record<Feature, string>> = {
  today: "/api/today", check: "/api/check?term=x", term: "/api/term?t=x", terms: "/api/terms", extension: "/api/item?id=x", compare: "/api/compare?ids=x", search: "/api/items?q=x", lists: "/api/board?kind=all", publisher: "/api/dev?name=x", sites: "/api/sites", here: "/api/sites/here?s=x.com", beside: "/api/item/here?id=x", ports: "/api/ports",
  signals: "/api/signals", reports: "/api/week", record: "/data/record.json", replay: "/api/replay", following: "/api/follow?t=x", mine: "/api/mine", listing: "/api/listing", names: "/api/name", feed: "/feed.xml", download: "/data/export/terms.csv",
};

describe("a stopped feature", () => {
  test("answers nobody, an administrator included, and starts again", async () => {
    const { boss, ann, save } = await start(FEATURES);
    for (const [f, path] of Object.entries(ASKED)) for (const who of [ann, boss]) {
      const r = await who.ask(path);
      expect([f, r.status, await r.json()]).toEqual([f, 403, { error: expect.any(String), stopped: true }]);
    }
    expect((await ann.ask("/mcp", { body: { jsonrpc: "2.0", id: 1, method: "tools/list" } })).status).toBe(403);
    await save(rules([]));
    for (const [f, path] of Object.entries(ASKED)) expect([f, (await ann.ask(path)).status === 403]).toEqual([f, false]);
  });
  test("is stopped as well while uses are only counted, and is said to the app", async () => {
    const { ann, out } = await start(["ports"], false);
    expect((await out.ask("/api/ports")).status).toBe(403);
    expect((await ann.json<Me>("/api/me")).off).toEqual(["ports"]);
  });
  test("three times Closed is stopped too, for an administrator as well", async () => {
    const { boss, save } = await start([]), r = rules([]);
    r.features.ports = { visitor: 0, member: 0, pro: 0 };
    await save(r);
    expect([(await boss.json<Me>("/api/me")).off, (await boss.ask("/api/ports")).status]).toEqual([["ports"], 403]);
  });
  test("keeps its numbers; a page that says nothing about it changes nothing; each turn is written down", async () => {
    const { s, boss, save } = await start(["check"]), r = rules();
    r.features.check = { visitor: 1, member: 3, pro: 30 };
    await save(r);
    const now = (await boss.json<AdminLimits>(LIST)).rules;
    expect([now.off, now.features.check]).toEqual([["check"], { visitor: 1, member: 3, pro: 30 }]);
    await save({ ...now, off: [] });
    expect((await boss.json<AdminLimits>(LIST)).rules.features.check).toEqual({ visitor: 1, member: 3, pro: 30 });
    expect(s.rows("SELECT target FROM admin_log WHERE what = 'switch' ORDER BY rowid")).toEqual([{ target: "check:stopped" }, { target: "weekly:started" }, { target: "download:started" }, { target: "check:started" }]);
  });
  test("the page of the switches changes them alone, for an administrator only", async () => {
    const { s, boss, ann, save } = await start(["check"]), r = rules(), AT = "/api/admin/switches";
    r.features.ports = { visitor: 0, member: 7, pro: 70 };
    await save(r);
    expect((await ann.ask(AT, { body: { off: [] } })).status).toBeGreaterThanOrEqual(403);
    for (const off of [undefined, "ports", ["nothing"]]) expect((await boss.ask(AT, { body: { off } })).status).toBe(400);
    const now = (await boss.json<AdminLimits>(AT, { body: { off: ["ports"] } })).rules;
    expect([now.off, now.on, now.features.ports]).toEqual([["ports"], true, { visitor: 0, member: 7, pro: 70 }]);
    expect((await ann.ask("/api/ports")).status).toBe(403);
    expect(s.rows<{ target: string }>("SELECT target FROM admin_log WHERE what = 'switch' ORDER BY rowid").slice(-2)).toEqual([{ target: "check:started" }, { target: "ports:stopped" }]);
  });
  test("takes its tools from the AI apps, and the others do not name them", async () => {
    const all = (await (await start([], true, {} as Db)).tools()).map((t) => t.name);
    expect(Object.keys(TOOL_OF).filter((t) => !all.includes(t))).toEqual([]);
    for (const f of new Set(Object.values(TOOL_OF))) {
      const gone = Object.keys(TOOL_OF).filter((t) => TOOL_OF[t] === f), left = await (await start([f], true, {} as Db)).tools();
      expect(left.map((t) => t.name)).toEqual(all.filter((t) => !gone.includes(t)));
      for (const t of gone) expect(JSON.stringify(left)).not.toContain(t);
    }
  });
  test("the app opens on the first page there is", async () => {
    const { ann } = await start(["today", "terms"]), r = await ann.ask("/app");
    expect([r.status, r.headers.get("Location")]).toEqual([302, "https://x.test/app/week"]);
    expect(homeOf(FEATURES)).toBe("/method");
  });
});

describe("the texts", () => {
  const landing = readFileSync("web/landing/index.html", "utf8");
  const docs = ["en", "zh"].flatMap((l) => readdirSync(`docs/guide/${l}`).filter((f) => f.endsWith(".md")).map((f): [string, string] => [`${l}/${f}`, readFileSync(`docs/guide/${l}/${f}`, "utf8")]));
  const texts: [string, string][] = [["landing", landing], ["landing zh", landingZh(landing)], ["shell", readFileSync("web/index.html", "utf8")], ...docs];
  test("marks are in pairs, name features, and are gone from what is sent", () => {
    for (const [name, t] of texts) {
      const open = [...t.matchAll(/<!--(on|off) ([^>]*)-->/g)];
      expect([name, open.length]).toEqual([name, (t.match(/<!--\/(on|off)-->/g) ?? []).length]);
      for (const m of open) for (const f of m[2].split("|")) expect([name, FEATURES.includes(f as Feature)]).toEqual([name, true]);
      for (const off of [[], ...FEATURES.map((f) => [f]), FEATURES]) expect([name, off, /<!--\/?(on|off)\b/.test(bySwitch(t, off))]).toEqual([name, off, false]);
    }
  });
  test("no page keeps a link to what is stopped", () => {
    for (const off of [...FEATURES.map((f) => [f]), FEATURES]) for (const [name, t] of texts) {
      const html = withoutLinks(bySwitch(t, off), off, "https://x.test");
      expect([name, off, [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1]).filter((h) => stoppedHref(h, off, "https://x.test"))]).toEqual([name, off, []]);
    }
  });
  test("agent.md says nothing of a stopped tool's question", () => {
    expect(agentMarkdown("https://x.test", [], "", ["check"]).length).toBeLessThan(agentMarkdown("https://x.test", []).length);
  });
  test("the site map leaves its pages out", () => {
    const xml = "<urlset><url><loc>https://x.test/record</loc></url><url><loc>https://x.test/app/term?t=a</loc></url><url><loc>https://x.test/blog</loc></url></urlset>";
    expect(sitemapWithout(xml, ["record", "term"], "https://x.test")).toBe("<urlset><url><loc>https://x.test/blog</loc></url></urlset>");
  });
});

test("a page of two features stands while one runs, and its parts go with their own", () => {
  expect([stoppedPath("/app/items", ["lists"]), stoppedPath("/app/items", ["lists", "search"]), stoppedPath("/app", ["today"]), stoppedPath("/app/removal", FEATURES)]).toEqual([false, true, false, false]);
  expect(["/app/items?b=new", "/app/items?q=x", "/app/items", "/app?view=terms", "https://else.test/app/ports"].map((h) => stoppedHref(h, ["lists", "today", "ports"], "https://x.test"))).toEqual([true, false, false, true, false]);
});
test("the administrator is told about every page and tool that goes", () => {
  for (const f of FEATURES) {
    const t = touches(f, [f]);
    expect([f, t.pages.length + t.also.length > 0]).toEqual([f, true]);
  }
  expect(touches("lists", ["lists", "search"]).pages).toEqual(["Extensions"]);
  expect(pageFeatures("/export")).toEqual(["download", "feed"]);
});
