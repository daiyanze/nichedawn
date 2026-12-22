// Mail an administrator writes to people with an account: the letter, templates, who gets it, and that nobody gets it twice. No network.
import { describe, expect, test } from "bun:test";
import { MAILING } from "../src/config";
import { letter } from "../src/mail";
import { sweepMailings } from "../src/mailing";
import type { Me, AccountPage, AdminMail, AdminMailingPage, MailPerson, MailStep, MailTemplate } from "../src/me";
import { site } from "./help/site";

const AT = "/api/admin/mail", OFF = { page: "https://n.example/off?k=1", press: "https://n.example/api/off?k=1" };
const dana = { name: "Dana", email: "dana@x.test" };

describe("a letter", () => {
  const of = (body: string, to = dana) => letter({ lang: "en", subject: "Hi {name}", body }, to, OFF);
  test("has paragraphs, headings, lists, links and bold, in the page and as text", () => {
    const m = of("Hello {name},\nsecond line\n\n# Head\n- one\n- **two**\n\nSee [the blog](https://n.example/blog?a=1&b=2) or https://n.example/x.");
    expect(m.subject).toBe("Hi Dana");
    expect(m.html).toContain("Hello Dana,<br>second line</p>");
    expect(m.html).toMatch(/<h2[^>]*>Head<\/h2><ul/);
    expect(m.html).toMatch(/<li[^>]*><b[^>]*>two<\/b><\/li>/);
    expect(m.html).toContain('href="https://n.example/blog?a=1&amp;b=2"');
    expect(m.html).toContain('href="https://n.example/x"');
    expect(m.text).toContain("Head\n- one\n- two\n\nSee the blog (https://n.example/blog?a=1&b=2) or https://n.example/x.");
  });
  test("nothing written, and no name, becomes markup", () => {
    const m = of("<b>x</b> [a](javascript:alert) {name}", { name: "[Win](https://evil.test) <i>\n**A**", email: "a@x.test" });
    expect(m.html).not.toMatch(/<b>|<i>|href="javascript|href="https:\/\/evil/);
    expect(m.subject).not.toContain("\n");
    expect(of("{name}", { name: " ", email: "kim@x.test" }).text).toStartWith("kim\n");
  });
  test("carries the way out, except when everybody has to get it", () => {
    expect(of("x").headers).toEqual({ "List-Unsubscribe": `<${OFF.press}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
    expect(of("x").html).toContain(OFF.page);
    const must = letter({ lang: "zh", subject: "x", body: "x" }, dana, null);
    expect(must.headers).toBeUndefined();
    expect(must.html).not.toContain("不再接收");
  });
});

async function start(names = ["ann", "bob", "cy"], over: Parameters<typeof site>[0] = {}) {
  const s = site(over), boss = s.browser(), ann = s.browser();
  await boss.byCode("boss@x.test");
  await ann.byCode("ann@x.test");
  for (const n of names.slice(1)) s.rows(`INSERT INTO user (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES (?, ?, ?, 1, '2026-12-01', '2026-12-01')`, `id-${n}`, n, `${n}@x.test`);
  const id = (n: string) => s.rows<{ id: string }>("SELECT id FROM user WHERE email = ?", `${n}@x.test`)[0].id;
  s.mails.length = 0;
  const none = { subject: "", body: "" }, words = { subject: "News for {name}", body: "Hello" };
  const draft = { en: words, zh: none, must: false, ids: names.map(id), id: "k".repeat(20) };
  const post = <T>(what: string, body: unknown) => boss.json<T>(`${AT}-${what}`, { body });
  const run = async (m: { id: string }) => { let r: MailStep; do r = await post<MailStep>("go", { id: m.id }); while (r.mailing.wait && !r.error); return r; };
  return { s, boss, ann, id, draft, post, run, to: () => s.mails.map((m) => m.to.join()).sort() };
}

test("only an administrator, from a page of this site", async () => {
  const { s, ann, boss, draft } = await start();
  for (const p of [AT, "/api/admin/user-ids"]) expect((await ann.ask(p)).status).toBe(403);
  for (const w of ["send", "go", "test", "people", "template"]) expect((await ann.ask(`${AT}-${w}`, { body: draft })).status).toBe(403);
  expect((await boss.ask(`${AT}-send`, { body: draft, headers: { Origin: "https://evil.test" } })).status).toBe(403);
  expect((await boss.ask(`${AT}-other`, { body: {} })).status).toBe(404);
  expect(s.mails).toEqual([]);
});

test("everyone chosen gets one of their own, once, however often it is pressed", async () => {
  const { s, boss, draft, post, run, to } = await start();
  const { mailing } = await post<MailStep>("send", draft);
  expect([mailing.wait, s.mails.length]).toEqual([3, 0]);
  await post("send", draft);
  await Promise.all([run(mailing), run(mailing)]);
  await run(mailing);
  expect(to()).toEqual(["ann@x.test", "bob@x.test", "cy@x.test"]);
  expect(s.mails.find((m) => m.to[0] === "bob@x.test")!.subject).toBe("News for bob");
  const page = await boss.json<AdminMail>(AT);
  expect(page.mailings).toMatchObject([{ en: draft.en, sent: 3, failed: 0, wait: 0 }]);
  expect(s.rows("SELECT * FROM admin_log WHERE what = 'mail-send'")).toHaveLength(1);
});

test("a draft is saved as it is written, listed, sent once, and then stays as it was sent", async () => {
  const { s, boss, id, draft, post, run, to } = await start(), page = () => boss.json<AdminMail>(AT), one = () => boss.json<AdminMailingPage>(`${AT}-one?id=${draft.id}`);
  await post("save", { ...draft, en: { ...draft.en, subject: "" }, ids: [id("ann")] });
  expect((await page()).mailings).toMatchObject([{ id: draft.id, draft: true, en: { subject: "" }, to: 1, wait: 0 }]);
  await post("save", { ...draft, en: { ...draft.en, body: " Hel" } });
  expect(await one()).toMatchObject({ en: { body: " Hel" }, people: [{ email: "ann@x.test" }, { email: "bob@x.test" }, { email: "cy@x.test" }] });
  expect(await post<MailStep>("go", { id: draft.id })).toMatchObject({ mailing: { sent: 0 } }); // nobody waits yet
  expect(s.mails).toEqual([]);
  await run((await post<MailStep>("send", { ...draft, ids: draft.ids.slice(0, 2) })).mailing);
  expect(to()).toEqual(["ann@x.test", "bob@x.test"]);
  // a save that was still on its way
  await post("save", { ...draft, en: { ...draft.en, body: "late" } });
  expect(await one()).toMatchObject({ draft: false, en: { body: "Hello" }, to: 2, people: [] });
  expect((await boss.ask(`${AT}-drop`, { body: { id: draft.id } })).status).toBe(400);
  await post("save", { ...draft, id: "d".repeat(20) });
  await post("drop", { id: "d".repeat(20) });
  expect((await page()).mailings).toHaveLength(1);
  expect(s.rows("SELECT * FROM mail_to")).toHaveLength(2);
});

test("everyone gets the version in their language, English while nobody knows it, and the only one there is", async () => {
  const { s, ann, boss, draft, post, run } = await start(), zh = { subject: "{name} 的通知", body: "你好" }, got = () => Object.fromEntries(s.mails.map((m) => [m.to[0].split("@")[0], m.subject]));
  expect((await ann.json<Me>("/api/me")).user!.lang).toBeNull();
  expect((await ann.ask("/api/account/lang", { body: { lang: "fr" } })).status).toBe(400);
  await ann.json("/api/account/lang", { body: { lang: "zh" } });
  expect([(await ann.json<Me>("/api/me")).user!.lang, (await ann.json<AccountPage>("/api/account")).lang]).toEqual(["zh", "zh"]);
  s.rows("UPDATE user SET lang = 'en' WHERE id = 'id-bob'");
  expect((await post<{ people: MailPerson[] }>("people", { ids: draft.ids })).people.map((p) => p.lang)).toEqual(["zh", "en", null]);

  await run((await post<MailStep>("send", { ...draft, zh })).mailing);
  expect(got()).toEqual({ ann: "ann 的通知", bob: "News for bob", cy: "News for cy" });
  expect(s.mails.find((m) => m.to[0] === "ann@x.test")!.text).toContain("不再接收");
  s.mails.length = 0;
  await run((await post<MailStep>("send", { ...draft, id: "e".repeat(20) })).mailing);
  expect(got().ann).toBe("News for ann");
  s.mails.length = 0;
  await run((await post<MailStep>("send", { ...draft, en: draft.zh, zh, id: "z".repeat(20) })).mailing);
  expect(got().bob).toBe("bob 的通知");
  expect((await boss.json<AdminMailingPage>(`${AT}-one?id=${"z".repeat(20)}`)).en.subject).toBe("");
});

test("more people than one step takes", async () => {
  const names = ["ann", ...Array.from({ length: MAILING.atOnce + 3 }, (_, i) => `p${i}`)], { draft, post, run, to, boss } = await start(names);
  const { mailing } = await post<MailStep>("send", draft);
  expect((await post<MailStep>("go", { id: mailing.id })).mailing).toMatchObject({ sent: MAILING.atOnce, wait: 4 });
  await run(mailing);
  expect(new Set(to()).size).toBe(names.length);
  expect((await boss.json<{ ids: string[] }>("/api/admin/user-ids?show=all&q=p1")).ids).toContain("id-p1");
});

test("over the day's share everybody else waits: the rest is for login codes", async () => {
  const { s, boss, draft, post, run } = await start(), was = MAILING.perDay;
  MAILING.perDay = 2;
  try {
    const { mailing } = await post<MailStep>("send", draft);
    const r = await run(mailing);
    expect([r.mailing.sent, r.mailing.wait, s.mails.length]).toEqual([2, 1, 2]);
    expect(r.error).toStartWith("2 mails went out in the last 24 hours.");
    expect(await boss.json<AdminMail>(AT)).toMatchObject({ perDay: 2, room: 0 });
    s.rows("UPDATE mail_to SET at = at - 86400001 WHERE state = 'sent'");
    expect(await run(mailing)).toMatchObject({ mailing: { sent: 3, wait: 0 }, error: null });
  } finally { MAILING.perDay = was; }
});

test("a mail without an address, a subject, a text or a way to send is refused", async () => {
  const { s, boss, draft } = await start();
  for (const over of [{ ids: [] }, { en: { subject: " ", body: "x" } }, { en: { subject: "x", body: "" } }, { en: draft.zh }, { zh: { subject: "half", body: "" } }, { id: "" }, { en: { subject: "x", body: "x".repeat(MAILING.body + 1) } }, { ids: Array.from({ length: MAILING.most + 1 }, (_, i) => `i${i}`) }])
    expect((await boss.ask(`${AT}-send`, { body: { ...draft, ...over } })).status).toBe(400);
  expect(s.rows("SELECT id FROM mailings")).toEqual([]);
});

test("the link in the mail stops the next one; what everybody has to get still comes", async () => {
  const { s, ann, boss, id, draft, post, run, to } = await start();
  await run((await post<MailStep>("send", draft)).mailing);
  const sent = s.mails.find((m) => m.to[0] === "ann@x.test")!, press = new URL(/<(.+)>/.exec((sent as unknown as { headers: Record<string, string> }).headers["List-Unsubscribe"])![1]);
  const k = press.searchParams.get("k")!, anyone = s.browser();
  expect(sent.text).toContain(`/app/mail-off?k=${k}`);
  expect((await anyone.ask(`/api/mail-off?k=${k}`)).status).toBe(405); // opened by a mail scanner: nothing happens
  expect((await anyone.ask(`/api/mail-off?k=${k.slice(0, -1)}x`, { method: "POST" })).status).toBe(404);
  expect((await anyone.ask(`/api/mail-off?k=${id("bob")}.${k.split(".")[1]}`, { method: "POST" })).status).toBe(404);
  // as Gmail sends it: a form, from nowhere
  expect((await anyone.ask(`/api/mail-off?k=${k}`, { method: "POST", headers: { Origin: "null", "Content-Type": "application/x-www-form-urlencoded" } })).status).toBe(200);
  expect((await ann.json<AccountPage>("/api/account")).mails).toBe(false);
  expect((await post<{ people: MailPerson[] }>("people", { ids: draft.ids })).people.map((p) => p.off)).toEqual([true, false, false]);

  s.mails.length = 0;
  const second = (await run((await post<MailStep>("send", { ...draft, id: "l".repeat(20) })).mailing)).mailing;
  expect([to(), second.off]).toEqual([["bob@x.test", "cy@x.test"], 1]);
  expect((await boss.json<AdminMailingPage>(`${AT}-one?id=${second.id}`)).missed).toEqual([{ email: "ann@x.test", state: "off", error: null }]);

  s.mails.length = 0;
  await run((await post<MailStep>("send", { ...draft, must: true, id: "m".repeat(20) })).mailing);
  expect(to()).toHaveLength(3);
  expect(s.mails[0].text).not.toContain("mail-off");
  expect(await ann.json<{ mails: boolean }>("/api/account/mails", { body: { on: true } })).toEqual({ mails: true });
  expect((await ann.json<AccountPage>("/api/account")).mails).toBe(true);
});

test("a failed one is tried again when asked; over the limit everybody waits; one cut off is not sent twice", async () => {
  let code: string | null = "E_RECIPIENT_NOT_ALLOWED";
  const got: string[] = [], { s, post, run, draft } = await start();
  s.env.EMAIL = { send: async (m: { to: string[] }) => { if (code) throw Object.assign(new Error("no"), { code }); got.push(m.to[0]); } } as never;
  const { mailing } = await post<MailStep>("send", draft);
  expect((await run(mailing)).mailing).toMatchObject({ sent: 0, failed: 3, wait: 0 });
  code = "E_DAILY_LIMIT_EXCEEDED";
  expect((await post<MailStep>("retry", { id: mailing.id })).mailing).toMatchObject({ failed: 0, wait: 3 });
  const over = await run(mailing);
  expect(over.mailing).toMatchObject({ failed: 0, wait: 3 });
  expect(over.error).toContain("E_DAILY_LIMIT_EXCEEDED");
  code = null;
  s.rows("UPDATE mail_to SET state = 'busy', at = 5 WHERE user_id = 'id-bob'");
  expect((await run(mailing)).mailing).toMatchObject({ sent: 2, unsure: 1, wait: 0 });
  expect((await post<MailStep>("retry", { id: mailing.id })).mailing.wait).toBe(0);
  expect(got).toHaveLength(2);
});

test("a test goes to the site's own address and nobody else", async () => {
  const { s, boss, draft, post } = await start(undefined, { ALERT_EMAIL_TO: "me@x.test" });
  expect(await post<{ to: string[] }>("test", draft)).toEqual({ to: ["me@x.test"] });
  expect(s.mails.map((m) => m.to)).toEqual([["me@x.test"]]);
  await post("test", { ...draft, zh: { subject: "通知", body: "你好" } });
  expect(s.mails.map((m) => m.subject.slice(0, 4))).toEqual(["News", "News", "通知"]); // one for each language
  s.env.ALERT_EMAIL_TO = "";
  expect((await boss.ask(`${AT}-test`, { body: draft })).status).toBe(400);
});

test("templates: some to begin with, saved, changed and deleted", async () => {
  const { boss, draft, post } = await start(), list = async () => (await boss.json<AdminMail>(AT)).templates;
  expect((await list()).length).toBe(5);
  expect((await list()).every((t) => t.en.subject && t.en.body && t.zh.subject && t.zh.body)).toBe(true); // the pairs became one
  const made = await post<{ id: string; templates: MailTemplate[] }>("template", { ...draft, id: "", name: "Mine" });
  expect(made.templates.find((t) => t.id === made.id)).toMatchObject({ id: made.id, name: "Mine", en: draft.en, zh: draft.zh });
  await post("template", { ...draft, id: made.id, name: "Mine", zh: { subject: "x", body: "Other" } });
  expect((await list()).find((t) => t.id === made.id)!.zh.body).toBe("Other");
  expect((await boss.ask(`${AT}-template`, { body: { ...draft, id: "", name: " " } })).status).toBe(400);
  expect((await boss.ask(`${AT}-template`, { body: { ...draft, id: "gone", name: "x" } })).status).toBe(404);
  await post("template-drop", { id: made.id });
  expect((await list()).length).toBe(5);
});

test("what is kept goes with the account, and after a time", async () => {
  const { s, ann, draft, post, run } = await start();
  await run((await post<MailStep>("send", draft)).mailing);
  await ann.ask("/api/account/mails", { body: { on: false } });
  expect((await ann.ask("/api/account/delete", { body: {} })).status).toBe(200);
  expect(s.rows("SELECT user_id FROM mail_to")).toHaveLength(2);
  expect(s.rows("SELECT * FROM mail_off")).toEqual([]);
  await sweepMailings(s.db);
  expect(s.rows("SELECT id FROM mailings")).toHaveLength(1);
  await sweepMailings(s.db, Date.now() + (MAILING.keepDays + 1) * 86400_000);
  expect([s.rows("SELECT id FROM mailings"), s.rows("SELECT * FROM mail_to")]).toEqual([[], []]);
});
