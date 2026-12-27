// Sponsorships from the application to the last day, through the Worker. No network.
import { describe, expect, test } from "bun:test";
import { LIMITS, PRO, SPONSOR } from "../src/config";
import type { AdminHome, AdminSponsorDone, AdminSponsors, Me, MySponsorships, SponsorForm, SponsorPlace, SponsorPlan, SponsorsNow } from "../src/me";
import { addDays, answerBy, cleanLine, cleanLink, dayOf, dealOf, firstFree, isFree, lastDay, pictureType, priceOf, wrongWords } from "../src/places";
import { landingPrices, pricingPage } from "../src/pricing";
import { onlySponsoring, withSponsoring } from "../src/selling";
import { sponsorMail, type SponsorNews } from "../src/sponsormail";
import { isSponsoring, listSponsors, readPrices, sponsorOverdue, sweepSponsors } from "../src/sponsors";
import { toZh } from "../src/tozh";
import { site } from "./help/site";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const DAY = 86400_000, today = dayOf(Date.now()), START = addDays(today, 10);
const ask = (over: object = {}) => ({ places: ["table", "rail"], start: START, name: "ListingLab", line: "See which screenshot brings installs", zh: "", url: "https://listinglab.example/?ref=nichedawn", logo: PNG, note: "Hello", lang: "en", ...over });

/** A site that is open for sponsors, its administrator, and Mia, who wants to be one. */
async function open(on = true) {
  const s = site(), boss = s.browser(), mia = s.browser();
  await boss.byCode("boss@x.test");
  if (on) await boss.ask("/api/admin/sponsor-prices", { body: { ...SPONSOR.first, on: true } });
  await mia.byCode("mia@listinglab.example");
  const mine = () => mia.json<MySponsorships>("/api/sponsor/mine"), admin = () => boss.json<AdminSponsors>("/api/admin/sponsors");
  const act = (what: string, body: object) => boss.ask(`/api/admin/sponsor-${what}`, { body });
  const apply = async (over: object = {}) => (await mia.json<MySponsorships>("/api/sponsor/apply", { body: ask(over) })).list[0];
  /** All the way to paid. The first day is moved to today when it should be up. */
  const up = async (over: object = {}) => {
    const { id } = await apply(over);
    await act("approve", { id, pay: "https://buy.stripe.com/x" });
    s.raw.query("UPDATE sponsorships SET start = ?, ends = ? WHERE id = ?").run(today, lastDay(today), id);
    expect((await act("paid", { id })).status).toBe(200);
    return id;
  };
  return { s, boss, mia, mine, admin, act, apply, up };
}

describe("the rules", () => {
  const p = SPONSOR.first;
  test("the three together cost less, and a sum never costs more than its parts", () => {
    expect(priceOf(p, ["table"])).toBe(49);
    expect(priceOf(p, ["table", "rail"])).toBe(78);
    expect(priceOf(p, ["table", "rail", "blog"])).toBe(89);
    expect(priceOf({ ...p, all: { price: 200, open: true } }, ["table", "rail", "blog"])).toBe(107);
    expect(priceOf({ ...p, all: { price: 89, open: false } }, ["table", "rail", "blog"])).toBe(107);
    // the crossed-out price is what the three really cost one by one, and there is none when nothing is saved
    expect(dealOf(p)).toEqual({ price: 89, was: 107, saved: 18, percent: 17 });
    expect(dealOf({ ...p, all: { price: 107, open: true } })).toBeNull();
    expect(dealOf({ ...p, all: { price: 89, open: false } })).toBeNull();
    expect(dealOf({ ...p, places: { ...p.places, blog: { price: 29, open: false } } })).toBeNull();
    // the GitHub page is no part of the three: it is added to them, and it alone can be paused
    const open = { ...p, places: { ...p.places, github: { price: 19, open: true } } };
    expect(p.places.github.open).toBe(false);
    expect(priceOf(open, ["table", "rail", "blog", "github"])).toBe(108);
    expect(dealOf(open, ["table", "rail", "blog", "github"])).toMatchObject({ price: 108, was: 126, saved: 18 });
    expect(priceOf(open, ["table", "rail", "github"])).toBe(97);
  });
  test("the first free day is after everything in the way, and other places do not count", () => {
    const taken = [{ place: "table" as SponsorPlace, start: "2027-01-10", ends: "2027-02-08" }, { place: "rail" as SponsorPlace, start: "2027-02-20", ends: "2027-03-21" }];
    expect(firstFree(taken, ["blog"], "2027-01-01")).toBe("2027-01-01");
    expect(firstFree(taken, ["table"], "2027-01-01")).toBe("2027-02-09");
    expect(firstFree(taken, ["table", "rail"], "2027-01-01")).toBe("2027-03-22");
    expect(isFree(taken, ["table"], "2027-02-08")).toBe(false);
    expect(lastDay("2027-01-11")).toBe("2027-02-09");
  });
  test("an answer is promised in working days", () => {
    expect(dayOf(answerBy(Date.parse("2026-12-23T04:00:00Z")))).toBe("2026-12-25");
    expect(dayOf(answerBy(Date.parse("2026-12-25T04:00:00Z")))).toBe("2026-12-29");
  });
  test("only a plain https address of a named host is a link", () => {
    expect(cleanLink("listinglab.example/a?b=1")).toBe("https://listinglab.example/a?b=1");
    for (const bad of ["http://a.example", "javascript:alert(1)", "https://127.0.0.1/", "https://localhost", "https://u:p@a.example", "https://a.example:8443/", "https://a b.example", "", `https://a.example/${"x".repeat(600)}`]) expect([bad, cleanLink(bad)]).toEqual([bad, null]);
  });
  test("words lose what cannot be seen, and are counted in letters", () => {
    expect(cleanLine(" a\u202e\n b\u200b ")).toBe("a b");
    expect(wrongWords({ name: "插".repeat(24), line: "x", zh: "", url: "https://a.example" })).toEqual({});
    expect(Object.keys(wrongWords({ name: "x".repeat(25), line: "", zh: "y".repeat(61), url: "x" }))).toEqual(["name", "zh", "url"]);
    expect(Object.keys(wrongWords({ name: "x", line: "", zh: "", url: "https://a.example" }))).toEqual(["line"]);
  });
  test("a picture is what its bytes say", () => {
    expect(pictureType(new TextEncoder().encode("<svg onload=x>"))).toBeNull();
    expect(pictureType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
  });
  test("prices are whole dollars", () => {
    expect(readPrices({ ...SPONSOR.first, on: true })).toMatchObject({ on: true, mail: 19 });
    for (const bad of [null, {}, { ...SPONSOR.first, mail: 1.5 }, { ...SPONSOR.first, places: { table: { price: 0, open: true } } }]) expect(typeof readPrices(bad)).toBe("string");
  });
});

describe("while it is closed", () => {
  test("the links in the footers come and go with the switch, and an administrator has the one in the app all along", async () => {
    const { s, boss, mia } = await open(false), nobody = s.browser(), landing = await Bun.file("web/landing/index.html").text();
    const inApp = () => Promise.all([boss, mia, nobody].map(async (b) => (await b.json<Me>("/api/me")).sponsoring));
    expect([await inApp(), await isSponsoring(s.env)]).toEqual([[true, false, false], false]);
    for (const on of [true, false]) {
      await boss.ask("/api/admin/sponsor-prices", { body: { ...SPONSOR.first, on } });
      expect([await inApp(), await isSponsoring(s.env)]).toEqual([[true, on, on], on]);
    }
    const link = '<li><a href="/app/sponsor">Sponsor us</a></li>';
    expect(withSponsoring(landing, false)).not.toMatch(/sponsoring|\/app\/sponsor/);
    expect(withSponsoring(landing, true)).toContain(link);
    expect(toZh(landing)).toContain(onlySponsoring('<li><a href="/app/sponsor">赞助我们</a></li>'));
  });
  test("a database that does not answer takes no public page down: the links stay as they were", async () => {
    const down = { LOGIN: "try", ACCOUNTS: { prepare: () => { throw new Error("D1 is down"); } } } as never;
    expect(await isSponsoring(down)).toBe(false);
    const { s, boss } = await open(false), now = Date.now();
    await boss.ask("/api/admin/sponsor-prices", { body: { ...SPONSOR.first, on: true } });
    s.raw.run("ALTER TABLE settings RENAME TO away");
    expect(await isSponsoring(s.env, now + 3600_000)).toBe(true);
  });
  test("nobody but an administrator can tell that it is there", async () => {
    const { s, boss, mia } = await open(false), nobody = s.browser();
    for (const b of [mia, nobody]) {
      expect((await b.ask("/api/sponsor/form")).status).toBe(404);
      expect(await b.json<SponsorsNow>("/api/sponsor")).toEqual({ shown: {} });
    }
    expect((await mia.ask("/api/sponsor/mine")).status).toBe(404);
    expect((await mia.ask("/api/sponsor/apply", { body: ask() })).status).toBe(404);
    expect((await nobody.ask("/api/sponsor/apply", { body: ask() })).status).toBe(401);
    expect(await boss.json<SponsorForm>("/api/sponsor/form")).toMatchObject({ trial: true, visits: null, taken: [] });
    expect((await boss.ask("/api/sponsor/apply", { body: ask() })).status).toBe(200);
  });
  test("an ad that is up is shown to the administrator only", async () => {
    const { s, boss, mia, up, act } = await open();
    await up();
    await act("prices", { ...SPONSOR.first, on: false });
    expect(Object.keys((await boss.json<SponsorsNow>("/api/sponsor")).shown)).toEqual(["table", "rail"]);
    expect((await mia.json<SponsorsNow>("/api/sponsor")).shown).toEqual({});
    // but whoever has one can still see to it
    expect((await mia.ask("/api/sponsor/mine")).status).toBe(200);
    expect((await s.browser().json<SponsorsNow>("/api/sponsor")).shown).toEqual({});
  });
});

describe("who sees none", () => {
  const seen = async (b: { json: <T>(p: string) => Promise<T> }) => Object.keys((await b.json<SponsorsNow>("/api/sponsor")).shown).length > 0;
  test("each plan is set on its own, and saving prices leaves it alone", async () => {
    const { s, boss, mia, up, act, admin } = await open(), nobody = s.browser(), now = Date.now();
    await up();
    const { id } = s.raw.query("SELECT id FROM user WHERE email = 'mia@listinglab.example'").get() as { id: string };
    s.rows("UPDATE user SET trial_from = NULL, trial = NULL WHERE id = ?", id);
    const plans = async (...hides: string[]) => { expect((await act("plans", { hides })).status).toBe(200); return seen(mia); };
    const order = (n: string, plan: string, days: number, paid = now) => s.rows("INSERT INTO pro_orders (id, user_id, at, plan, days, price, currency, state, paid, started) VALUES (?, ?, ?, ?, ?, 100, 'cny', 'paid', ?, ?)", n, id, String(paid), plan, String(days), String(paid), String(paid));
    expect((await admin()).prices.hides).toEqual(["day", "month", "year"]);
    expect([await seen(mia), await plans("free"), await seen(nobody)]).toEqual([true, false, true]);
    s.rows("UPDATE user SET trial_from = ?, trial = ? WHERE id = ?", String(now), String(now + DAY), id);
    // what a Worker keeps for a few seconds is asked again for the page itself
    expect([await plans("free"), await plans("trial")]).toEqual([true, false]);
    order("m", "month", 30);
    expect([await plans("trial", "year"), await plans("month")]).toEqual([true, false]);
    // a year that waits behind the month was paid for with none
    order("y", "year", 365, now + 1);
    expect([await plans("year"), await plans("day"), await plans()]).toEqual([false, true, true]);
    await plans("year", "month");
    await act("prices", { ...SPONSOR.first, on: true, hides: [] });
    expect((await admin()).prices.hides).toEqual(["month", "year"]);
    for (const hides of [null, ["all"], "free"]) expect((await act("plans", { hides })).status).toBe(400);
    expect((await mia.ask("/api/admin/sponsor-plans", { body: { hides: [] } })).status).toBe(403);
  });
  test("the prices say what each plan does, and nothing while sponsors are closed", () => {
    const offer = { once: { ...PRO.first, open: true }, sub: null, pack: PRO.first.pack }, rules = { on: true, features: LIMITS.first };
    const page = (hides: SponsorPlan[] | null, days: number | null = 7) => pricingPage("<!--pricing-->", "en", offer, rules, null, { days }, hides);
    const land = (hides: SponsorPlan[] | null) => landingPrices("<!--pricing-->", "zh", offer, rules, { days: 7 }, hides);
    const cells = (t: string) => [...t.matchAll(/<li><span>(?:Sponsors on the site|网站上的赞助)<\/span><b>([^<]*)/g)].map((m) => m[1]);
    for (const t of [page(null), page([]), land(null)]) expect(t).not.toMatch(/[Ss]ponsor|赞助|ADS/);
    expect(cells(page(["day", "month", "year"]))).toEqual(["Shown", "Hidden", "Hidden"]);
    expect(page(["day", "month", "year"])).toContain("<tr><td>Sponsors on the site</td><td>Shown</td><td>–</td><td>Hidden</td></tr>");
    expect(page(["day", "month", "year"])).toContain("Sponsors stay on the site.");
    expect(page(["year"])).toContain("<td>Hidden with Pro for 1 year</td>");
    expect(page(["trial"])).toContain("Sponsors are hidden during it.");
    // with no trial given it counts for nothing
    expect(page(["trial"], null)).not.toMatch(/sponsor/i);
    expect(cells(land(["trial", "day"]))).toEqual(["不显示", "不显示", "显示"]);
    // where the month and the year differ, each says its own
    expect(land(["year"])).toContain('<span>网站上的赞助</span><b class="prturn"><span class="pr-month">显示</span><span class="pr-year">不显示</span></b>');
  });
});

describe("asking", () => {
  test("what was asked for is kept, confirmed by mail, and takes the places", async () => {
    const { s, mine, apply, admin, boss } = await open(), a = await apply();
    expect(a).toMatchObject({ state: "open", places: ["table", "rail"], price: 78, start: START, ends: lastDay(START), name: "ListingLab" });
    await s.settle();
    expect(s.mails.at(-1)).toMatchObject({ to: ["mia@listinglab.example"], subject: "We have your application for ListingLab" });
    expect((await admin()).list).toMatchObject([{ email: "mia@listinglab.example", note: "Hello", account: true }]);
    expect((await boss.json<AdminHome>("/api/admin/home")).waiting.sponsors).toBe(1);
    expect((await mine()).list[0].log.map((l) => l.what)).toEqual(["asked"]);
    expect((await boss.json<SponsorForm>("/api/sponsor/form")).taken).toHaveLength(2);
  });
  test("wrong words, days and pictures are refused and nothing is kept", async () => {
    const { s, mia } = await open();
    for (const over of [{ places: [] }, { places: ["mail"] }, { start: today }, { start: "2027-02-30" }, { start: addDays(today, 400) }, { name: "" }, { line: "x".repeat(61) }, { url: "http://a.example" }, { logo: "" }, { logo: "data:image/svg+xml;base64,PHN2Zz4=" }, { logo: `data:image/png;base64,${btoa("<svg onload=alert(1)>")}` }, { logo: `data:image/png;base64,${"A".repeat(90_000)}` }])
      expect([JSON.stringify(over).slice(0, 40), (await mia.ask("/api/sponsor/apply", { body: ask(over) })).status]).toEqual([JSON.stringify(over).slice(0, 40), 400]);
    expect((await mia.ask("/api/sponsor/apply", { body: ask(), headers: { Origin: "https://evil.test" } })).status).toBe(403);
    expect(s.rows("SELECT id FROM sponsorships")).toEqual([]);
  });
  test("two people cannot have the same place in the same days", async () => {
    const { s } = await open(), two = await Promise.all(["a@x.test", "b@x.test"].map(async (m) => { const b = s.browser(); await b.byCode(m); return b; }));
    const got = await Promise.all(two.map((b) => b.ask("/api/sponsor/apply", { body: ask() })));
    expect(got.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await two[1].ask("/api/sponsor/apply", { body: ask({ places: ["blog"] }) })).status).toBe(200);
    expect(await (await two[1].ask("/api/sponsor/apply", { body: ask({ start: addDays(START, 3), lang: "zh" }) })).text()).toContain("起有空");
  });
  test("a place that is not for sale cannot be asked for, and nobody can take them all", async () => {
    const { act, mia, apply } = await open();
    await act("prices", { on: true, places: { table: { price: 49, open: true }, rail: { price: 29, open: false }, blog: { price: 29, open: true }, github: { price: 19, open: false } }, all: { price: 89, open: true }, mail: 19 });
    expect((await mia.ask("/api/sponsor/apply", { body: ask() })).status).toBe(409);
    for (let i = 0; i < SPONSOR.perPerson; i++) await apply({ places: ["table"], start: addDays(START, 30 * i) });
    expect((await mia.ask("/api/sponsor/apply", { body: ask({ places: ["blog"] }) })).status).toBe(429);
  });
  test("somebody else's is not theirs to see or to change", async () => {
    const { s, apply } = await open(), { id, logo } = await apply(), eve = s.browser();
    await eve.byCode("eve@x.test");
    expect((await eve.json<MySponsorships>("/api/sponsor/mine")).list).toEqual([]);
    for (const what of ["cancel", "edit", "words", "refund"]) expect((await eve.ask(`/api/sponsor/${what}`, { body: ask({ id }) })).status).toBe(404);
    expect((await eve.ask(logo)).status).toBe(404);
    expect((await eve.ask("/api/sponsor/apply", { body: ask({ logo, places: ["blog"] }) })).status).toBe(400);
    expect((await eve.ask("/api/admin/sponsors")).status).toBe(403);
  });
});

describe("from the answer to the last day", () => {
  test("approved, paid, up, counted, down", async () => {
    const { s, mia, mine, apply, act, boss } = await open(), { id } = await apply(), nobody = s.browser();
    expect((await act("approve", { id, pay: "" })).status).toBe(400);
    const yes = (await (await act("approve", { id, pay: "https://buy.stripe.com/test", zh: "看哪张截图带来安装" })).json()) as AdminSponsorDone;
    expect(yes.error).toBeNull();
    expect(s.mails.at(-1)!.text).toContain("https://buy.stripe.com/test");
    expect(s.mails.at(-1)!.text).toContain("看哪张截图带来安装");
    expect((await mine()).list[0]).toMatchObject({ state: "approved", zh: "看哪张截图带来安装", pay: "https://buy.stripe.com/test" });
    expect((await act("approve", { id, pay: "https://buy.stripe.com/test" })).status).toBe(409);
    expect((await act("paid", { id, receipt: "https://pay.stripe.com/receipts/x" })).status).toBe(200);
    // not before its first day
    expect((await nobody.json<SponsorsNow>("/api/sponsor")).shown).toEqual({});
    s.raw.query("UPDATE sponsorships SET start = ?, ends = ?").run(today, lastDay(today));
    const now = await nobody.json<SponsorsNow>("/api/sponsor");
    expect(now).toMatchObject({ shown: { table: { id, name: "ListingLab" }, rail: { id } } });
    expect(JSON.stringify(now)).not.toContain("mia@");
    const logo = await nobody.ask(now.shown.table!.logo);
    expect([logo.status, logo.headers.get("Content-Type"), logo.headers.get("X-Content-Type-Options")]).toEqual([200, "image/png", "nosniff"]);
    for (const b of [{ id, place: "table", what: "view" }, { id, place: "table", what: "view" }, { id, place: "table", what: "click" }, { id, place: "blog", what: "view" }, { id: "nope", place: "table", what: "view" }, { id, place: "table", what: "x" }]) expect((await nobody.ask("/api/sponsor/seen", { body: b })).status).toBe(204);
    await nobody.ask("/api/sponsor/seen", { body: { id, place: "rail", what: "view" }, headers: { "User-Agent": "Googlebot/2.1" } });
    expect((await nobody.ask("/api/sponsor/seen", { body: { id, place: "rail", what: "view" }, headers: { Origin: "https://evil.test" } })).status).toBe(403);
    await s.settle();
    expect((await mine()).list[0].counts).toEqual([{ day: today, place: "table", views: 2, clicks: 1 }]);
    // over: it is gone the day after
    s.raw.query("UPDATE sponsorships SET start = ?, ends = ?").run(addDays(today, -30), addDays(today, -1));
    expect((await nobody.json<SponsorsNow>("/api/sponsor"))).toEqual({ shown: {} });
    expect((await mia.ask("/api/sponsor/words", { body: ask({ id }) })).status).toBe(409);
    expect((await boss.json<SponsorForm>("/api/sponsor/form")).taken).toEqual([]);
  });
  test("one line is enough, and we write the other before we say yes", async () => {
    const { apply, act, mine } = await open(), { id } = await apply({ line: "", zh: "看哪张截图带来安装" }), pay = "https://buy.stripe.com/x";
    expect((await act("approve", { id, pay })).status).toBe(400);
    expect((await act("approve", { id, pay, line: "See which screenshot brings installs" })).status).toBe(200);
    expect((await mine()).list[0]).toMatchObject({ state: "approved", line: "See which screenshot brings installs", zh: "看哪张截图带来安装" });
  });
  test("whoever is up can go on the day after the last, however late they ask", async () => {
    const { s, mia, up, mine } = await open(), id = await up(), ends = addDays(today, 1);
    s.raw.query("UPDATE sponsorships SET ends = ? WHERE id = ?").run(ends, id);
    const { logo } = (await mine()).list[0];
    expect((await mia.ask("/api/sponsor/apply", { body: ask({ logo, start: addDays(ends, 2) }) })).status).toBe(400);
    expect((await mia.ask("/api/sponsor/apply", { body: ask({ logo, start: addDays(ends, 1) }) })).status).toBe(200);
  });
  test("asked for a change, the sponsor changes it, the days too", async () => {
    const { s, mia, mine, apply, act, admin } = await open(), { id } = await apply();
    expect((await act("ask", { id, reply: "" })).status).toBe(400);
    await act("ask", { id, reply: "Please say what it does" });
    expect(s.mails.at(-1)!.text).toContain("Please say what it does");
    expect((await mine()).list[0]).toMatchObject({ state: "ask", said: "Please say what it does" });
    // its own days are not in its own way
    expect((await mia.ask("/api/sponsor/edit", { body: ask({ id, line: "Tests store screenshots", start: addDays(START, 2), places: ["table", "rail", "blog"] }) })).status).toBe(200);
    expect((await admin()).list[0]).toMatchObject({ state: "open", line: "Tests store screenshots", price: 89, start: addDays(START, 2) });
  });
  test("new words wait for a yes while the old ones stay up", async () => {
    const { s, mia, up, act, admin } = await open(), id = await up(), line = async () => (await s.browser().json<SponsorsNow>("/api/sponsor")).shown.table!.line;
    await mia.ask("/api/sponsor/words", { body: ask({ id, line: "New line" }) });
    expect(await line()).toBe("See which screenshot brings installs");
    expect((await admin()).list[0].next).toMatchObject({ line: "New line" });
    expect((await act("words-no", { id, reply: "Too short" })).status).toBe(200);
    expect(await line()).toBe("See which screenshot brings installs");
    await mia.ask("/api/sponsor/words", { body: ask({ id, line: "Newer line" }) });
    await act("words-ok", { id, zh: "新的一句" });
    expect(await line()).toBe("Newer line");
  });
  test("the price comes back within seven days, not after", async () => {
    const { s, mia, up, act, mine } = await open(), id = await up();
    s.raw.query("UPDATE sponsorships SET start = ?").run(addDays(today, -7));
    expect((await mia.ask("/api/sponsor/refund", { body: { id } })).status).toBe(409);
    s.raw.query("UPDATE sponsorships SET start = ?").run(addDays(today, -6));
    expect((await mia.ask("/api/sponsor/refund", { body: { id } })).status).toBe(200);
    expect((await s.browser().json<SponsorsNow>("/api/sponsor")).shown).toEqual({});
    await act("refunded", { id });
    expect((await mine()).list[0]).toMatchObject({ state: "stopped", refund: "done" });
    expect(s.mails.at(-1)!.subject).toBe("Your $78 is on its way back");
  });
  test("paid late: all its days from today, unless somebody else has them", async () => {
    const { s, apply, act, mine } = await open(), { id } = await apply();
    await act("approve", { id, pay: "https://buy.stripe.com/x" });
    s.raw.query("UPDATE sponsorships SET start = ?, ends = ?").run(addDays(today, -2), addDays(today, 27));
    await act("paid", { id });
    expect((await mine()).list[0]).toMatchObject({ state: "paid", start: today, ends: lastDay(today) });
    // two more days for days that were missed
    expect((await act("longer", { id, n: 2, reply: "We were down" })).status).toBe(200);
    expect((await mine()).list[0].ends).toBe(addDays(lastDay(today), 2));
  });
  test("days cannot be added over the next sponsor's", async () => {
    const { up, apply, act } = await open(), id = await up();
    await apply({ start: addDays(lastDay(today), 1) });
    expect((await act("longer", { id, n: 2 })).status).toBe(409);
  });
  test("one written down by hand belongs to whoever has that address", async () => {
    const { mine, act } = await open();
    const r = await act("add", { ...ask(), email: "Mia@listinglab.example", start: today, price: 0 });
    expect(r.status).toBe(200);
    const { id } = (await r.json()) as AdminSponsorDone;
    expect((await act("approve", { id })).status).toBe(200);
    expect((await act("paid", { id })).status).toBe(200);
    expect((await mine()).list[0]).toMatchObject({ id, state: "paid", price: 0 });
  });
});

describe("the calendar", () => {
  test("not paid in time, the place is free again; five days before the end we ask; each is said once", async () => {
    const { s, apply, act, mine, up } = await open(), { id } = await apply({ places: ["blog"], start: addDays(START, 40) }), now = Date.now();
    await act("approve", { id, pay: "https://buy.stripe.com/x" });
    const live = await up();
    s.mails.length = 0;
    await sweepSponsors(s.env, now + (SPONSOR.payDays + 1) * DAY);
    await sweepSponsors(s.env, now + (SPONSOR.payDays + 1) * DAY);
    expect(s.mails.map((m) => m.subject)).toEqual(["The place for ListingLab is free again"]);
    expect((await mine()).list.find((x) => x.id === id)!.state).toBe("lapsed");
    await sweepSponsors(s.env, now + 25 * DAY);
    await sweepSponsors(s.env, now + 26 * DAY);
    expect(s.mails.slice(1).map((m) => m.subject)).toEqual([expect.stringContaining("is shown until")]);
    expect(s.rows("SELECT id FROM sponsorships WHERE told = 'ending'")).toEqual([{ id: live }]);
  });
  test("one that starts later is announced on its day", async () => {
    const { s, apply, act } = await open(), { id } = await apply();
    await act("approve", { id, pay: "https://buy.stripe.com/x" });
    await act("paid", { id });
    s.mails.length = 0;
    await sweepSponsors(s.env);
    expect(s.mails).toEqual([]);
    await sweepSponsors(s.env, Date.parse(`${START}T00:30:00Z`));
    expect(s.mails.map((m) => m.subject)).toEqual(["ListingLab is up"]);
  });
  test("an application that waits is mentioned before the promise is broken", async () => {
    const { s, apply } = await open();
    expect(await sponsorOverdue(s.db)).toBeNull();
    await apply();
    expect(await sponsorOverdue(s.db, Date.now() + 5 * DAY)).toMatchObject({ title: "1 sponsor waits for an answer" });
  });
  test("old ones go, their pictures and counts with them", async () => {
    const { s, mia, apply } = await open(), { id } = await apply();
    await mia.ask("/api/sponsor/cancel", { body: { id } });
    await sweepSponsors(s.env, Date.now() + (SPONSOR.keepDays - 1) * DAY);
    expect(s.rows("SELECT id FROM sponsorships")).toHaveLength(1);
    await sweepSponsors(s.env, Date.now() + (SPONSOR.keepDays + 1) * DAY);
    for (const t of ["sponsorships", "sponsor_logos", "sponsor_log"]) expect(s.rows(`SELECT * FROM ${t}`)).toEqual([]);
  });
});

test("the GitHub page: paused until it is opened, then its sponsor stands there from the first day to the last", async () => {
  const { s, boss, mia, mine, act, up } = await open(), prices = (on: boolean) => boss.ask("/api/admin/sponsor-prices", { body: { ...SPONSOR.first, on, places: { ...SPONSOR.first.places, github: { price: 25, open: true } } } }), out = s.browser(), svg = async () => { const r = await out.ask("/api/sponsor/github.svg"); return { r, body: await r.text() }; };
  const none = await svg(), to = async () => (await out.ask("/api/sponsor/github")).headers.get("Location");
  expect([none.r.status, none.r.headers.get("Content-Type"), none.body.includes("text")]).toEqual([200, "image/svg+xml; charset=utf-8", false]);
  expect(await to()).toEndWith("/app/sponsor");
  expect((await mia.ask("/api/sponsor/apply", { body: ask({ places: ["github"] }) })).status).toBe(409);
  await up({ places: ["table", "rail", "blog"] });
  expect((await svg()).body).toBe(none.body);
  await prices(true);
  const id = await up({ places: ["github"], name: "<b>&Lab", line: "It's \"new\"" }), shown = await svg();
  expect(shown.body).toContain("&lt;b&gt;&amp;Lab");
  expect(shown.body).toContain("It&#39;s &quot;new&quot;");
  expect(shown.body).toContain("data:image/png;base64,");
  expect(shown.body).not.toContain("<b>");
  expect(shown.r.headers.get("Cache-Control")).toBe("no-cache");
  expect(await to()).toBe("https://listinglab.example/?ref=nichedawn");
  const it = (await mine()).list.find((x) => x.id === id)!;
  expect([it.price, it.counts]).toEqual([25, [{ day: today, place: "github", views: 0, clicks: 1 }]]);
  // closed again: nobody outside sees it, on GitHub neither
  await prices(false);
  expect((await svg()).body).toBe(none.body);
  await prices(true);
  await act("stop", { id, reply: "x", refund: true });
  expect((await svg()).body).toBe(none.body);
});

test("prices that were saved before a place was added still work", async () => {
  const { s, boss } = await open(), { github, ...older } = SPONSOR.first.places;
  s.raw.query("UPDATE settings SET value = ? WHERE key = 'sponsors'").run(JSON.stringify({ ...SPONSOR.first, on: true, places: { ...older, rail: { price: 35, open: false } } }));
  expect((await boss.json<SponsorForm>("/api/sponsor/form")).prices.places).toMatchObject({ rail: { price: 35, open: false }, github });
});

test("deleting the account takes everything down", async () => {
  const { s, mia, up } = await open();
  await up();
  await mia.ask("/api/sponsor/wish", { body: { on: true } });
  expect((await listSponsors(s.db, Date.now())).wishes).toBe(1);
  expect((await mia.ask("/api/account/delete", { body: {} })).status).toBe(200);
  for (const t of ["sponsorships", "sponsor_logos", "sponsor_log", "sponsor_counts", "sponsor_wishes"]) expect(s.rows(`SELECT * FROM ${t}`)).toEqual([]);
  expect((await s.browser().json<SponsorsNow>("/api/sponsor")).shown).toEqual({});
});

test("the mails: in both languages, nothing of a sponsor's can become markup, and the payment link is in one of them only", () => {
  const f = { name: "<b>x</b>", line: "a & b", zh: "一句", places: ["table" as const], start: "2027-01-11", ends: "2027-02-09", price: 49, said: "Well <i>", pay: "https://buy.stripe.com/x", due: Date.parse("2027-01-08"), by: "7 January", today: "2027-01-05" };
  for (const what of ["asked", "change-asked", "approved", "paid", "live", "ending", "declined", "lapsed", "words-ok", "words-no", "longer", "stopped", "refunded"] as SponsorNews[]) for (const lang of ["en", "zh"] as const) {
    const m = sponsorMail(lang, what, f);
    expect(m.html).not.toMatch(/<b>x|<i>/);
    expect(m.text).toContain("/app/sponsor/mine".slice(0, what === "approved" ? 0 : undefined));
    expect(m.text.includes("buy.stripe.com")).toBe(what === "approved");
    expect(m.subject + m.text).not.toMatch(/undefined|null|·|→/);
  }
  expect(sponsorMail("zh", "approved", f).text).toContain("1 月 8 日");
});
