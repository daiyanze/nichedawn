// The terms and the privacy policy (docs/legal/<lang>/*.md, src/legal.ts): made into pages, linked and served. No network.
import { describe, expect, test } from "bun:test";
import { readDocs } from "../lean/docs";
import { frontMatter, markdown } from "../lean/markdown";
import { BLOG_LANGS } from "../src/blog";
import { CONTACT, DAYS_LEFT_OPEN, LIMITS, LOGIN, SPONSOR } from "../src/config";
import worker, { type Env } from "../src/index";
import { LEGAL_PAGES, legalFile, legalFiles, legalPath, legalText, legalUrls, SOLD, type Legal } from "../src/legal";
import { ORIGIN } from "../src/summary";
import { docVars } from "../web/lib/docvars";

const tpl = await Bun.file("web/blog/index.html").text(), landing = await Bun.file("web/landing/index.html").text();
const docs: Legal = { en: await readDocs("docs/legal/en", docVars()), zh: await readDocs("docs/legal/zh", docVars()) };
const out = legalFiles(tpl, landing, docs);

describe("the pages", () => {
  test("all of them, in both languages, with nothing left unfilled and one title each", () => {
    expect(Object.keys(out).sort()).toEqual(["en", "zh"].flatMap((l) => ["commerce", "privacy", "terms"].flatMap((f) => ["-credits", "-day-credits", "-day", ""].map((x) => `${l}/${f}${x}.txt`))));
    for (const [f, text] of Object.entries(out)) {
      expect(text, f).not.toMatch(/\{\{|<!--(day|credits)|&lt;!--/);
      expect(text.match(/<h1/g), f).toHaveLength(1);
    }
  });
  test("the two languages say the same: the same day, sections and list items", () => {
    for (const slug of LEGAL_PAGES) for (const sold of SOLD) {
      const [en, zh] = BLOG_LANGS.map((l) => ({ text: legalText(docs[l].find((d) => d.slug === slug)!.text, sold) }));
      expect(frontMatter(zh.text).meta.updated).toBe(frontMatter(en.text).meta.updated);
      const shape = (t: string) => [...markdown(t).html.matchAll(/<(h2|li|p)\b/g)].map((m) => m[1]);
      expect(shape(zh.text)).toEqual(shape(en.text));
    }
  });
  test("each page speaks of credits only while they are sold, and offers a single day only while that is", () => {
    for (const l of BLOG_LANGS) for (const slug of LEGAL_PAGES) for (const day of ["", "-day"]) {
      const says = (f: string) => /\bcredits?\b(?! decisions)|点数|クレジット|ポイント/i.test(out[f]);
      expect([slug, says(`${l}/${slug}${day}.txt`), says(`${l}/${slug}${day}-credits.txt`)]).toEqual([slug, false, true]);
    }
    for (const l of BLOG_LANGS) for (const credits of ["", "-credits"]) {
      const single = (f: string) => [/single day/i, /1 天(：|的只)/, /1 日は/].some((r) => r.test(out[f]));
      expect([l, credits, single(`${l}/commerce${credits}.txt`), single(`${l}/commerce-day${credits}.txt`)]).toEqual([l, credits, false, true]);
      const gone = /not sold at the moment|目前不出售/;
      expect([l, credits, gone.test(out[`${l}/terms${credits}.txt`]), gone.test(out[`${l}/terms-day${credits}.txt`])]).toEqual([l, credits, true, false]);
    }
    expect([legalFile("/legal/zh/terms", { day: true, credits: false }), legalFile("/legal/terms", { day: true, credits: true }), legalFile("/legal/terms-credits", { day: false, credits: true })]).toEqual(["/legal/zh/terms-day.txt", "/legal/en/terms-day-credits.txt", null]);
  });
  test("the times named are the ones in the code", () => {
    for (const l of BLOG_LANGS) {
      const text = docs[l].find((d) => d.slug === "privacy")!.text;
      expect(text).toContain(String(LOGIN.sessionDays));
      expect(text).toContain(String(LOGIN.keepUsesDays));
      expect(text).toMatch(new RegExp(`${LIMITS.keepVisitorDays} (days|天)`));
      expect(docs[l].find((d) => d.slug === "terms")!.text).toMatch(new RegExp(`${SPONSOR.refundDays} (days|天)`));
    }
  });
  test("each names the address to write to", () => {
    for (const [f, text] of Object.entries(out)) expect(text, f).toContain(`<a href="mailto:${CONTACT}">${CONTACT}</a>`);
  });
  test("a page keeps to its language and names the other", () => {
    expect(out["zh/terms.txt"]).toContain('href="/legal/zh/privacy"');
    expect(out["zh/terms.txt"]).not.toMatch(/href="\/legal\/(terms|privacy)"/);
    expect(out["en/terms.txt"]).toContain(`hreflang="zh-CN" href="${ORIGIN}/legal/zh/terms"`);
  });
});

test("every footer links to the terms and the policy, and the terms to who sells Pro", async () => {
  for (const f of [landing, await Bun.file("web/index.html").text()]) for (const s of ["terms", "privacy"]) expect(f).toContain(`href="${legalPath("en", s)}"`);
  for (const l of BLOG_LANGS) expect(out[`${l}/terms.txt`]).toContain(`href="${legalPath(l, "commerce")}"`);
});

test("the Worker serves them, anything else is a 404", async () => {
  const env = { ASSETS: { fetch: async (r: Request) => { const f = new URL(r.url).pathname.replace("/legal/", ""); return f in out ? new Response(out[f]) : new Response("<app>", { headers: { "Content-Type": "text/html" } }); } } } as unknown as Env;
  const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
  const get = (p: string) => worker.fetch(new Request(`https://x.test${p}`), env, ctx);
  for (const { path } of legalUrls(docs)) {
    const r = await get(path);
    expect([path, r.status, r.headers.get("Content-Type")]).toEqual([path, 200, "text/html; charset=utf-8"]);
    const text = await r.text();
    expect(text).toContain(`<link rel="canonical" href="https://x.test${path}">`);
    expect(text).not.toContain(DAYS_LEFT_OPEN);
  }
  for (const p of ["/legal", "/legal/other", "/legal/en/terms"]) expect((await get(p)).status, p).toBe(404);
});
