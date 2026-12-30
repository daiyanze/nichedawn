// The lists of terms, a page at a time: what each view gives, how many different terms one person gets in a day, and that the files stay closed.
import { expect, test } from "bun:test";
import { LIMITS, LIST } from "../src/config";
import { handed, marksPage, offers, SHOWN, termsPage, type MarksAnswer, type TermsAnswer } from "../src/termlist";
import type { AdminLimits, Caps, DayOver } from "../src/me";
import type { TermIndex } from "../src/types";
import { termsFromCsv, type TermAnswer, type TermHistory } from "../web/lib/model";
import { site } from "./help/site";

const N = 300, DAY = "2026-12-22", OLD = "2026-12-21", name = (i: number) => `word${String(i).padStart(3, "0")}${i % 3 ? "" : " chatgpt"}`;
const row = (i: number, verdict = i === 7 ? "GO" : i === 8 ? "WATCH" : "SKIP", status = i % 10 === 9 ? "Dormant" : "New") => `${verdict},1,${name(i)},why,${i % 60},1,${1 + (i % 9)},"Lead ${i} (${i * 10}, 3d)",${i},0,${i * 10},0,${status},${i % 100},0,0,0,`;
const CSV = (rows: string[]) => `verdict,score,term,reasons,wave_days,newest_days,entrants,leader,leader_pace,best_follower_pace,max_users_relevant,n_10k_plus,status,early,s_early,s_growth,s_followers,tags\n${rows.join("\n")}\n`;
const NOW = CSV(Array.from({ length: N }, (_, i) => row(i))), WAS = CSV([row(1, "SKIP", "Heating"), row(2), row(7, "WATCH")]);
const idx: TermIndex = Object.fromEntries(Array.from({ length: N }, (_, i) => [name(i), { ...(i < 5 && { [OLD]: [1, i, i, 0, "S", 1] as TermIndex[string][string] }), [DAY]: [2, i * 3, i * 2, 0, "S", 1] as TermIndex[string][string] }]));
const hist: TermHistory = { [name(1)]: { [OLD]: ["Heating", 10, 40], [DAY]: ["New", 1] } };
const list = termsFromCsv(NOW), before = termsFromCsv(WAS), ask = (q: string) => termsPage(new URLSearchParams(q), list, before, idx, hist, DAY);

test("the table: one page, in the order asked for, with the counts of the whole list", () => {
  const a = ask("page=1&sort=pace&dir=desc");
  expect([a.total, a.match, a.page, a.rows.length, a.rows[0].pace]).toEqual([300, 270, 1, LIST.rows, 271]);
  expect(a.rows.map((t) => t.pace)).toEqual([...a.rows.map((t) => t.pace)].sort((x, y) => y - x));
  expect(a.status).toMatchObject({ New: 270, Dormant: 30 });
  expect(ask("sort=term&dir=asc").rows[0].term).toBe(name(0));
  // a filter and a search narrow it, and a size or a column that is none of ours changes nothing
  expect(ask("q=chatgpt&theme=chatgpt&min=60").rows.every((t) => t.theme === "chatgpt" && t.score >= 60)).toBe(true);
  expect(ask("size=5000&sort=constructor").rows).toHaveLength(LIST.rows);
  const w = ask("q=word001").rows[0];
  expect([w.moved, w.users, w.du, w.first, w.trend]).toEqual(["Was Heating yesterday", 3, 2, OLD, [1, 3]]);
  // the score's trend by one set of rules, up to the scan the row is from
  expect([w.scores, ask("q=word002").rows[0].scores]).toEqual([[40, 1], []]);
  expect(termsPage(new URLSearchParams("q=word001"), before, null, idx, hist, OLD).rows[0].scores).toEqual([10]);
});

test("no view names more than its share of the list", () => {
  for (const [q, most] of [["view=map", SHOWN.dots + SHOWN.side], ["view=lanes&status=012345", 6 * SHOWN.lane], ["view=themes", SHOWN.themes], ["view=similar", SHOWN.like + 1], ["view=compare", LIST.rows + 2], ["size=100", LIST.rows]] as const) {
    const n = handed(ask(q)).length;
    expect([q, n > 0 && n <= most]).toEqual([q, true]);
  }
  const map = ask("view=map");
  expect([map.dots!.length, map.dots!.filter((d) => d.term).length]).toEqual([270, SHOWN.dots]);
  // a box drawn around the others brings their names
  expect(ask("view=map&box=0~3~0~20").dots!.some((d) => d.term === name(1))).toBe(true);
  expect(ask("view=lanes").lanes!.map((l) => [l.status, l.n, l.rows.length])[0]).toEqual(["New", 270, SHOWN.lane]);
  expect(ask("view=themes&theme=chatgpt").groups).toMatchObject([{ name: "chatgpt", n: 90 }]);
  expect(ask(`view=similar&ref=${name(40)}`).ref?.term).toBe(name(40));
  const c = ask(`view=compare&t=${name(3)}&t=none`);
  expect([Object.keys(c.picked!), Object.keys(c.rows[0].days!)]).toEqual([[name(3)], [OLD, DAY]]);
});

test("Today: the newest call of each marked term, the latest scan's terms, and their number per platform", () => {
  const scans = [{ day: DAY, terms: list }, { day: OLD, terms: before }], ask = (q: string) => marksPage(new URLSearchParams(q), scans, DAY, idx, hist);
  expect(ask("")).toEqual({ marked: 2, terms: 270, rows: [], page: 0 });
  expect(ask("list=marked").rows.map((t) => [t.term, t.verdict, t.on])).toEqual([[name(7), "GO", DAY], [name(8), "WATCH", DAY]]);
  expect(ask("list=terms&host=chatgpt")).toMatchObject({ marked: 0, terms: 90 });
});

test("what Following offers", () => {
  expect(offers(idx, "word00", [name(1)]).map((x) => x.term)).not.toContain(name(1));
  expect(offers(idx, "word00", [])).toHaveLength(SHOWN.typed);
});

/** More pages a day than the tests of the terms themselves need. */
const PAGES = 10;
function start(terms: Partial<Caps["terms"]>) {
  const files: Record<string, unknown> = { "/data/index/days.json": { [OLD]: {}, [DAY]: {} }, "/data/index/terms.json": idx, "/data/index/latest.csv": NOW, [`/data/runs/${DAY}/judged.csv`]: NOW, [`/data/runs/${OLD}/judged.csv`]: WAS, "/data/index/history.json": {} };
  const ASSETS = { fetch: async (r: Request) => { const f = files[new URL(r.url).pathname]; return f === undefined ? new Response("<html>", { headers: { "Content-Type": "text/html" } }) : typeof f === "string" ? new Response(f) : Response.json(f); } } as unknown as Fetcher;
  const s = site({ LOGIN: "try", ASSETS });
  const set = (boss: ReturnType<typeof s.browser>) => boss.ask("/api/admin/limits", { body: { on: true, features: { ...LIMITS.first, terms: { ...LIMITS.first.terms, pro: PAGES }, today: { visitor: 3, member: null, pro: null } }, caps: { ...LIMITS.caps, terms: { ...LIMITS.caps.terms, ...terms } } } });
  return { s, set };
}

test("different terms a day: one seen again is free, past the end nothing new comes, and other accounts of the connection count too", async () => {
  const { s, set } = start({ visitor: 20, pro: 60, network: 100 }), boss = s.browser(), ann = s.browser(), bob = s.browser(), out = s.browser();
  await boss.byCode("boss@x.test"); await ann.byCode("ann@x.test"); await bob.byCode("bob@x.test");
  expect((await set(boss)).status).toBe(200);
  const page = (n: number) => `/api/terms?day=${DAY}&page=${n}`;
  // the page that crosses the line still goes
  for (const n of [0, 1, 0, 2, 1]) expect((await ann.ask(page(n))).status).toBe(200);
  const no = await ann.ask(page(3)), b = (await no.json()) as DayOver;
  expect([no.status, b.terms, b.rows, b.limit, b.pro]).toEqual([429, true, undefined, 60, null]);
  expect((await ann.ask(page(2))).status).toBe(200);
  // the same terms by another way are no new ones; another term's page is
  const seen = (await ann.json<TermsAnswer>(page(0))).rows[0].term;
  expect([(await ann.ask(`/api/term?t=${encodeURIComponent(seen)}`)).status, (await ann.ask(`/api/term?t=${name(1)}`)).status]).toEqual([200, 429]);
  expect(await ann.json<unknown[]>("/api/suggest?q=word00")).toEqual([]);
  expect((await ann.json<string[]>("/api/names")).length).toBe(N);
  // the accounts in their trial of one connection together: 75 by ann, 25 more by bob, and no more
  expect((await bob.ask(page(0))).status).toBe(200);
  for (const n of [3, 4]) expect([n, (await bob.ask(page(n))).status]).toEqual([n, n === 3 ? 200 : 429]);
  expect((await boss.ask(page(6))).status).toBe(200);
  // without a login: Today's lists, up to their own end
  expect((await out.ask("/api/marks?list=terms")).status).toBe(200);
  expect((await out.ask("/api/marks?list=terms&page=1")).status).toBe(429);
  expect((await out.json<MarksAnswer>("/api/marks")).terms).toBe(270);
  // set back by an administrator, it goes on
  const id = s.rows<{ id: string }>("SELECT id FROM user WHERE email = 'ann@x.test'")[0].id;
  await boss.ask("/api/admin/user-uses", { body: { id, feature: "all", n: 0 } });
  expect(s.rows<{ n: number }>("SELECT count(DISTINCT who) AS n FROM seen_terms")[0].n).toBe(3);
  // nothing in the table says who or what
  expect(JSON.stringify(s.rows("SELECT * FROM seen_terms"))).not.toMatch(new RegExp(`word|${id}`));
  expect((await boss.json<AdminLimits>("/api/admin/limits")).caps.terms.pro).toBe(60);
});

test("every page, order and filter of a list is a use; one term's answer has all its page needs", async () => {
  const { s, set } = start({}), boss = s.browser(), ann = s.browser();
  await boss.byCode("boss@x.test"); await ann.byCode("ann@x.test");
  await set(boss);
  const most = PAGES;
  // a list that is not there takes none
  expect([(await ann.ask("/api/terms?day=2020-01-01")).status, (await s.browser().ask("/api/terms")).status]).toEqual([404, 401]);
  for (let i = 0; i < most; i++) expect((await ann.ask(`/api/terms?day=${DAY}&${["", "page=1", "sort=pace", "q=chatgpt"][i % 4]}`)).status).toBe(200);
  // the way around it from before every page counted
  expect([(await ann.ask("/api/terms?scope=all")).status, (await ann.ask("/api/terms?scope=all&more=1&page=1")).status]).toEqual([429, 429]);
  const t = await ann.json<TermAnswer>(`/api/term?t=${name(1)}`);
  expect([Object.keys(t.days), t.row?.term]).toEqual([[OLD, DAY], name(1)]);
  expect(Object.keys(await ann.json<object>(`/api/readings?t=${name(1)},none`))).toEqual([name(1)]);
  // the files with all of it, however they are asked for
  for (const p of ["/data/index/terms.json", `/data/runs/${DAY}/judged.csv`]) for (const q of ["", "?for=terms"]) expect([p, (await ann.ask(p + q)).status]).toEqual([p, 403]);
  expect((await ann.ask("/data/index/latest.csv")).status).toBe(404);
});
