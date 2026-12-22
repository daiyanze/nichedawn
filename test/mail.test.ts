import { describe, expect, test } from "bun:test";
import { alertMail, dayAlerts } from "../src/alerts";
import { addresses, loginCode, notice, postMail, sendMail } from "../src/mail";
import type { DayData, Gap, Verdict } from "../src/types";

describe("mails", () => {
  test("the login code is in the subject, the text and the page, in one piece", () => {
    for (const lang of ["en", "zh"] as const) {
      const m = loginCode(lang, "012345", "n.example");
      for (const part of [m.subject, m.text, m.html]) expect(part).toContain("012345");
      expect(m.text).toContain("n.example");
      expect(m.html).toContain(lang === "zh" ? 'lang="zh-Hans"' : 'lang="en"');
    }
  });
  test("what a mail is filled with cannot become markup", () => {
    const m = notice({ title: "<b>x</b>", text: "a & <i>", action: { label: "<go>", href: 'https://n.example/?a="b' } });
    expect(m.html).not.toMatch(/<b>|<i>|<go>|"b"/);
    expect(m.text).toContain("a & <i>");
  });
  const day = (verdicts: Partial<Verdict>[], gaps: Partial<Gap>[] = []) => ({ day: "2026-12-19", verdicts, gaps }) as DayData;
  const mailOf = (d: DayData) => alertMail(d, dayAlerts(d), "https://n.example");
  test("a day with very many alerts stays short, and says how many are left out", () => {
    const m = mailOf(day([], (["delisted", "stale", "low_rating"] as const).flatMap((kind) => Array.from({ length: 400 }, (_, i) => ({ kind, id: `${kind}${i}`, name: `Extension ${i} ${"long ".repeat(12)}`, term: "", users: i, days: 400, rating: 2 })))));
    expect(m.subject).toMatch(/^Extension 399 long .*long… left the store$/);
    expect(m.html).toContain("and 397 more");
    // Gmail cuts a mail off at about 102 KB
    expect(m.html.length).toBeLessThan(60_000);
    expect(m.html).toContain('href="https://n.example/app/day/2026-12-19"');
  });
  test("calls carry the leader's figures, and the most used openings come first", () => {
    const m = mailOf(day(
      [{ term: "a b", verdict: "WATCH", leader: "Tool (new) (1290, 6d)", leader_pace: 214.6 }, { term: "c", verdict: "WATCH", leader: "", leader_pace: 0 }],
      [{ kind: "delisted", id: "s", name: "Small", term: "", users: 5 }, { kind: "delisted", id: "l", name: "Large", term: "", users: 1_000_000 }],
    ));
    expect(m.subject).toBe("2 keywords to watch");
    expect(m.text).toContain("- a b: 1,290 users, 215 new users a day, led by Tool (new)");
    expect(m.text).toContain("- Large: 1,000,000 users\n- Small: 5 users");
  });
  test("an extension that leads several keywords is one opening", () => {
    const g = { kind: "low_rating", id: "r", name: "Reviews", users: 3000, days: null, rating: 3.5, ratings: 1200 } as const;
    const m = mailOf(day([], [{ ...g, term: "video review" }, { ...g, term: "store reviews" }]));
    expect(m.subject).toBe("Reviews is rated 3.5");
    expect(m.text).toContain("1 new opening in");
    expect(m.text).toContain("- Reviews: 3,000 users, 3.5 from 1,200 ratings, leads “video review” and “store reviews”");
  });
  test("sending says what went wrong, and never throws", async () => {
    const to = addresses(" b@x.test, ,c@x.test "), mail = loginCode("en", "012345", "n.example"), taken: unknown[] = [], bodies: unknown[] = [];
    const binding = (send: (m: unknown) => Promise<unknown>) => ({ send });
    expect(await sendMail(binding(async (m) => { taken.push(m); }), to, mail)).toBeNull();
    expect(taken[0]).toEqual({ from: { name: "Nichedawn", email: "mail@nichedawn.com" }, to: ["b@x.test", "c@x.test"], ...mail });
    expect(await sendMail(binding(async () => { throw Object.assign(new Error("not set up"), { code: "E_SENDER_DOMAIN_NOT_AVAILABLE" }); }), to, mail)).toBe("E_SENDER_DOMAIN_NOT_AVAILABLE not set up");
    const ok = (async (_: unknown, init: RequestInit) => { bodies.push(JSON.parse(String(init.body))); return new Response("{}"); }) as unknown as typeof fetch;
    expect(await postMail("acc", "k", to, mail, ok)).toBeNull();
    expect(bodies[0]).toEqual({ from: { name: "Nichedawn", address: "mail@nichedawn.com" }, to: ["b@x.test", "c@x.test"], ...mail });
    expect(await postMail("acc", "k", to, mail, (async () => new Response("no", { status: 403 })) as unknown as typeof fetch)).toBe("HTTP 403 no");
    expect(await postMail("acc", "k", to, mail, (async () => { throw new Error("down"); }) as unknown as typeof fetch)).toBe("down");
  });
});
