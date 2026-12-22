import { describe, expect, test } from "bun:test";
import { alertMail, type Alert } from "../src/alerts";
import { addresses, loginCode, notice, sendMail } from "../src/mail";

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
  test("a day with very many alerts stays short, and says how many are left out", () => {
    const many: Alert[] = Array.from({ length: 400 }, (_, i) => ({ day: "2026-12-19", kind: "WATCH", term: `term ${i}`, text: "why ".repeat(20) }));
    const m = alertMail("2026-12-19", many, "https://n.example");
    expect(m.html).toContain("385 more on the day's page");
    // Gmail cuts a mail off at about 102 KB
    expect(m.html.length).toBeLessThan(60_000);
    expect(m.html).toContain('href="https://n.example/app/day/2026-12-19"');
  });
  test("sending says what went wrong, and never throws", async () => {
    const mail = { from: "a@x.test", to: addresses(" b@x.test, ,c@x.test "), ...loginCode("en", "012345", "n.example") };
    const bodies: { to: string[]; html: string }[] = [];
    const ok = (async (_: unknown, init: RequestInit) => { bodies.push(JSON.parse(String(init.body))); return new Response("{}"); }) as unknown as typeof fetch;
    expect(await sendMail("k", mail, ok)).toBeNull();
    expect(bodies[0]).toMatchObject({ to: ["b@x.test", "c@x.test"], html: mail.html });
    expect(await sendMail("k", mail, (async () => new Response("no", { status: 403 })) as unknown as typeof fetch)).toBe("HTTP 403 no");
    expect(await sendMail("k", mail, (async () => { throw new Error("down"); }) as unknown as typeof fetch)).toBe("down");
  });
});
