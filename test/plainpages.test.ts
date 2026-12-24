// The plain pages for readers from a search engine: the manual, the track record, the weekly report and llms.txt. No network.
import { describe, expect, test } from "bun:test";
import { readDocs } from "../lean/docs";
import { REPORT } from "../src/config";
import worker, { type Env } from "../src/index";
import { llmsText } from "../src/llms";
import { manualFile, manualFiles, manualUrls, type Manual } from "../src/manual";
import type { Payoff, TrackRecord } from "../src/record";
import { recordFiles, recordUrls } from "../src/recordpage";
import { movedReport, span, weeklyFile, weeklyFiles, weeklyUrls, weekEnd, weekReport, weeksOver } from "../src/report";
import { ORIGIN } from "../src/summary";
import { docVars } from "../web/lib/docvars";
import { zhHref } from "../web/lib/twins";
import { zh } from "../web/shell/zh";

const tpl = await Bun.file("web/blog/index.html").text(), landing = await Bun.file("web/landing/index.html").text();
const manual: Manual = { en: await readDocs("docs/guide/en", docVars()), zh: await readDocs("docs/guide/zh", docVars()) };
const main = (page: string) => page.match(/<main[\s\S]*<\/main>/)![0];

const HEAD = "verdict,score,term,reasons,wave_days,newest_days,entrants,leader,leader_pace,best_follower_pace,max_users_relevant,n_10k_plus,status,early,s_early,s_growth,s_followers,tags";
const row = (term: string, o: { verdict?: string; age?: number; entrants?: number; leader?: string; pace?: number; big?: number; status?: string; tags?: string } = {}) =>
  `${o.verdict ?? "SKIP"},0,${term},r,${o.age ?? 5},1,${o.entrants ?? 3},"${o.leader ?? `Secret ${term}`} (400, 5d)",${o.pace ?? 20},1,400,${o.big ?? 0},${o.status ?? "New"},1,1,1,1,${o.tags ?? ""}`;
const meta = { new: 100, gone: 10, ids: 4000, fresh: 1, checked: 1, go: 0, watch: 0, skip: 0, top: "", prev: "", sweepErrors: 0, checkErrors: 0 };
const scan = (day: string, rows: string[]) => ({ day, meta, judged: [HEAD, ...rows].join("\n") });
const report = weekReport("2026-12-20", [
  scan("2026-12-13", [row("last week")]),
  scan("2026-12-19", [row("fast", { pace: 5 }), row("a <b>", { verdict: "WATCH", pace: 30 })]),
  scan("2026-12-20", [row("fast", { pace: 90 }), row("twin", { pace: 80, leader: "Secret fast" }), row("spam", { status: "Suspected spam" }), row("owned", { big: 1 }), row("old", { age: REPORT.newDays + 1 }), row("alone", { entrants: 1 }), row("one maker", { tags: "single-publisher|x" }), row("still", { pace: 0.4 })]),
])!;

describe("the weekly report", () => {
  test("the week's scans only, each keyword at its latest reading, and only those that may be listed", () => {
    expect(report).toMatchObject({ from: "2026-12-14", to: "2026-12-20", scans: 2, new: 200, gone: 20, listed: 4000, checked: 9, go: 0, watch: 1 });
    expect(report.top.map((x) => [x.term, x.pace])).toEqual([["fast", 90], ["a <b>", 30]]);
    expect(weekReport("2026-12-06", [])).toBeNull();
  });
  test("never more than the ten, and no extension is named", () => {
    const r = weekReport("2026-12-20", [scan("2026-12-20", Array.from({ length: 30 }, (_, i) => row(`t${i}`)))])!;
    expect(r.top).toHaveLength(10);
    expect(JSON.stringify([report, r])).not.toContain("Secret");
  });
  test("a week is over once its Sunday was scanned, or a later day", () => {
    expect([weekEnd("2026-12-14"), weekEnd("2026-12-20"), weekEnd("2026-12-21")]).toEqual(["2026-12-20", "2026-12-20", "2026-12-27"]);
    expect(weeksOver(["2026-12-16", "2026-12-19"])).toEqual([]);
    expect(weeksOver(["2026-12-16", "2026-12-20"])).toEqual(["2026-12-20"]);
    expect(weeksOver(["2026-12-16", "2026-12-22"])).toEqual(["2026-12-20"]);
  });
  test("the dates of a week in words", () => {
    expect(span("2026-12-14", "2026-12-20", "en")).toBe("14–20 December 2026");
    expect(span("2026-12-28", "2027-01-03", "en")).toBe("28 December 2026 – 3 January 2027");
    expect(span("2026-12-14", "2026-12-20", "zh")).toBe("2026 年 12 月 14–20 日");
    expect(span("2026-11-30", "2026-12-06", "zh")).toBe("2026 年 11 月 30 日 – 12 月 6 日");
  });
  test("its pages: the ones with a page are linked, names are escaped, the why is in the page's language", () => {
    const out = weeklyFiles(tpl, landing, [report], (t) => t === "fast");
    expect(Object.keys(out).sort()).toEqual(["en/2026-12-20.txt", "en/index.txt", "zh/2026-12-20.txt", "zh/index.txt"]);
    expect(out["en/2026-12-20.txt"]).toContain('<a href="/app/term?t=fast" translate="no">fast</a>');
    expect(out["en/2026-12-20.txt"]).toContain('<span translate="no">a &lt;b&gt;</span>');
    for (const x of report.top) { expect(zh(x.why)).not.toBeNull(); expect(out["zh/2026-12-20.txt"]).toContain(zh(x.why)!); }
    expect(weeklyFiles(tpl, landing, [], () => false)["en/index.txt"]).toContain("The first report");
    expect(weeklyUrls([])).toEqual([]);
  });
});

const point = (days: number, measured = 0) => ({ days, due: measured, measured, k1: Math.min(measured, 1), k10: 0, median: 50 });
const rec = (measured: number): TrackRecord => ({ from: "2026-12-16", to: "2026-12-22", flagged: 1, rules: [{ rule: 1, from: "2026-12-16", GO: 0, WATCH: 1, checkpoints: { GO: [], WATCH: [point(7, measured), point(30), point(90)] } }], rows: [{ term: "pdf tool", day: "2026-12-16", verdict: "WATCH", rule: 1, users: 23, at: {}, now: 70, now_day: "2026-12-22", taken: false }] });
const band = (from: number, to: number | null, n: number, k1: number) => ({ from, to, n, k1, median_users: 9, median_pace: 0.1 });
const pay: Payoff = { day: "2026-12-22", waves: 1374, from: "2025-12-22", bands: [band(0, 1, 1000, 43), band(15, null, 2000, 50)] };

describe("the track record's plain page", () => {
  const en = (r: TrackRecord | null, p: Payoff | null = pay) => main(recordFiles(tpl, landing, r, p, () => true)["en.txt"]);
  test("while nothing was read again it says when the first reading is due, and that the count is small", () => {
    const page = en(rec(0));
    expect(page).toContain("due on 2026-12-23");
    expect(page).toContain("too few to say");
    expect(page).not.toContain("Read again</th>");
    expect(page).toContain("43 (4.3%) reached 1,000 users");
  });
  test("a checkpoint shows once it was measured; no data leaves no broken part", () => {
    expect(en(rec(4))).toContain("1 of 4");
    expect(en(rec(4))).not.toContain("due on");
    const two = rec(4);
    two.rules.unshift({ rule: 2, from: "2026-12-25", GO: 2, WATCH: 18, checkpoints: { GO: [], WATCH: [] } });
    expect(en(rec(4))).not.toContain("By version of the rules");
    expect(en(two)).toContain("By version of the rules");
    expect(en(two)).toContain("<td>Version 2</td>");
    const none = en(null, null);
    expect(none).toContain("No keyword has been called");
    expect(none).not.toMatch(/NaN|undefined|null/);
  });
});

test("the manual: a page each and a list in both languages, whose links lead to the site's addresses", () => {
  const out = manualFiles(tpl, landing, manual);
  expect(Object.keys(out)).toHaveLength(2 * (manual.en.length + 1));
  for (const [f, text] of Object.entries(out)) {
    expect(text.match(/<h1/g), f).toHaveLength(1);
    for (const [, h] of main(text).matchAll(/href="(\/[^"#?]*)/g)) {
      const ok = /^\/(app(\/|$)|docs\/|record|feed\.xml$)/.test(h) || (manualFile(h) !== null && manualFile(h)!.replace("/manual/", "") in out);
      expect(ok, `${f}: ${h}`).toBe(true);
    }
  }
  expect(out["zh/start.txt"]).toContain('href="/record/zh"');
  expect(out["en/start.txt"]).toContain('href="/app/terms"');
});

test("a link to a public page as its Chinese address, once", () => {
  expect(["/blog", "/blog/a-post", "/manual", "/manual/verdict#x", "/record", "/report", "/legal/terms", "/app/record", "/manual/zh/start", "/records", "https://status.nichedawn.com"].map(zhHref))
    .toEqual(["/blog/zh", "/blog/a-post", "/manual/zh", "/manual/zh/verdict#x", "/record/zh", "/report/zh", "/legal/zh/terms", "/app/record", "/manual/zh/start", "/records", "https://status.nichedawn.com/zh"]);
});

describe("the Worker", () => {
  const all = (dir: string, files: Record<string, string>) => Object.entries(files).map(([f, t]) => [`/${dir}/${f}`, t]);
  const files: Record<string, string> = Object.fromEntries([...all("manual", manualFiles(tpl, landing, manual)), ...all("record", recordFiles(tpl, landing, rec(0), pay, () => true)), ...all("report", weeklyFiles(tpl, landing, [report], () => true)), ["/llms.txt", llmsText(manual.en, [], [report])]]);
  const env = { ASSETS: { fetch: async (r: Request) => { const f = files[new URL(r.url).pathname]; return f ? new Response(f) : new Response("<app>", { headers: { "Content-Type": "text/html" } }); } } } as unknown as Env;
  const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
  const get = (p: string) => worker.fetch(new Request(`https://x.test${p}`), env, ctx);
  test("every address of the sitemap is a whole page under its own address, in one language that names the other", async () => {
    for (const { path } of [...manualUrls(manual), ...recordUrls(), ...weeklyUrls([report])]) {
      const r = await get(path), text = await r.text();
      expect([path, r.status, r.headers.get("Content-Type")]).toEqual([path, 200, "text/html; charset=utf-8"]);
      expect(text).toContain(`<link rel="canonical" href="https://x.test${path}">`);
      expect(text).toContain('hreflang="x-default"');
      expect(text).not.toContain(ORIGIN);
      expect(text, path).not.toMatch(/\{\{|undefined|NaN/);
      expect(text).toContain(`<html lang="${path.includes("/zh") ? "zh-CN" : "en"}"`);
    }
  });
  test("other addresses there are a 404", async () => {
    for (const p of ["/manual/nothing", "/manual/index", "/manual/en", "/record/x", "/report/2026-12-13", "/report/x", "/weekly/x"]) expect((await get(p)).status, p).toBe(404);
    expect(weeklyFile("/report/zh/2026-12-20")).toBe("/report/zh/2026-12-20.txt");
  });
  test("the old addresses of the weekly report lead to the new ones", async () => {
    for (const [from, to] of [["/weekly", "/report"], ["/weekly/zh", "/report/zh"], ["/weekly/2026-12-20", "/report/2026-12-20"], ["/weekly/zh/2026-12-20/", "/report/zh/2026-12-20"]]) {
      const r = await get(from);
      expect([from, r.status, r.headers.get("Location")]).toEqual([from, 301, `https://x.test${to}`]);
    }
    expect(movedReport("/weekly/en")).toBeNull();
  });
  test("llms.txt has full addresses", async () => {
    const r = await get("/llms.txt"), text = await r.text();
    expect(r.headers.get("Content-Type")).toStartWith("text/plain");
    expect(text).toContain("(https://x.test/manual/verdict)");
    expect(text).not.toContain(ORIGIN);
  });
  test("the empty app shell names the plain page as the one to keep, or asks not to be listed", async () => {
    expect((await get("/app/record")).headers.get("Link")).toBe('<https://x.test/record>; rel="canonical"');
    expect((await get("/app/method/verdict")).headers.get("Link")).toBe('<https://x.test/manual/verdict>; rel="canonical"');
    expect((await get("/app/record")).headers.get("X-Robots-Tag")).toBeNull();
    for (const p of ["/app", "/app/terms", "/app/login"]) expect((await get(p)).headers.get("X-Robots-Tag"), p).toBe("noindex");
  });
});
