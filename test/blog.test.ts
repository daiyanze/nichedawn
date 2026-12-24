// The blog (docs/blog/<lang>/*.md, src/blog.ts): posts read, made into pages, linked and served. No network.
import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { readDocs, type DocFile } from "../lean/docs";
import { markdown } from "../lean/markdown";
import { BLOG_LANGS, blogFile, blogFiles, blogUrls, toPosts, type Posts } from "../src/blog";
import worker, { type Env } from "../src/index";
import { ORIGIN, sitemap } from "../src/summary";
import { docVars } from "../web/lib/docvars";

const tpl = await Bun.file("web/blog/index.html").text(), landing = await Bun.file("web/landing/index.html").text();
const doc = (file: string, title: string, body = "Text", meta = ""): DocFile =>
  ({ file, slug: file.slice(11, -3), title, group: "", description: `About ${title}`, text: `---\ntitle: ${title}\ndescription: About ${title}\n${meta}---\n${body}` });
const sample: Posts = {
  en: toPosts([doc("2026-12-01-old.md", "Old", "See [new](./2026-12-20-new.md) ![p](../img/p.png)"), doc("2026-12-20-new.md", 'New <b> $& "q"', "## A part", "updated: 2026-12-21\n")]),
  zh: toPosts([doc("2026-12-01-old.md", "旧文")]),
};

describe("pages", () => {
  const out = blogFiles(tpl, landing, sample);
  test("one page a post and a list a language, newest first, nothing left unfilled", () => {
    expect(Object.keys(out).sort()).toEqual(["en/feed.txt", "en/index.txt", "en/new.md", "en/new.txt", "en/old.md", "en/old.txt", "zh/feed.txt", "zh/index.txt", "zh/old.md", "zh/old.txt"]);
    for (const [f, text] of Object.entries(out)) expect(text, f).not.toMatch(/\{\{/);
    expect(out["en/index.txt"].indexOf("/blog/new")).toBeLessThan(out["en/index.txt"].indexOf("/blog/old"));
  });
  test("titles are escaped, a $ in one stays as it is", () => {
    expect(out["en/new.txt"]).toContain("<h1>New &lt;b&gt; $&amp; &quot;q&quot;</h1>");
    expect(out["en/new.txt"]).toContain('"headline":"New \\u003cb> $& \\"q\\""');
    expect(out["en/new.txt"]).toContain('"dateModified":"2026-12-21"');
  });
  test("links to other posts and images are the site's addresses, full ones in the feed", () => {
    expect(out["en/old.txt"]).toContain('<a href="/blog/new">new</a>');
    expect(out["en/old.txt"]).toContain('src="/blog/img/p.png"');
    expect(out["en/feed.txt"]).toContain(`href=&quot;${ORIGIN}/blog/new&quot;`);
  });
  test("a translated post names its other language, one that is not leads the menu to the list", () => {
    expect(out["en/old.txt"]).toContain(`hreflang="zh-CN" href="${ORIGIN}/blog/zh/old"`);
    expect(out["en/new.txt"]).not.toContain("hreflang");
    expect(out["en/new.txt"]).toContain("&quot;zh&quot;:&quot;/blog/zh&quot;");
  });
  test("a Chinese page has the bar and the footer in Chinese", () => {
    const page = out["zh/old.txt"], words = [...(page.match(/<header class="lptop">[\s\S]*?<\/header>/)![0] + page.match(/<footer class="foot">[\s\S]*?<\/footer>/)![0]).matchAll(/>([^<]*[A-Za-z][^<]*)</g)].map((m) => m[1].trim());
    expect(page).toContain('<html lang="zh-CN"');
    expect(words.filter((t) => !/\p{Script=Han}/u.test(t) && !/^(Nichedawn|GitHub|Agent|&copy; 2026 Nichedawn)$/.test(t))).toEqual([]);
  });
  test("a wrong file name or day says which file", () => {
    for (const f of [doc("2026-13-01-x.md", "X"), doc("2026-12-01-zh.md", "X"), doc("2026-12-01-x.md", "X", "", "updated: soon\n")]) expect(() => toPosts([f])).toThrow(f.file);
  });
});

/** The pages outside the app a post may link to. */
const PLAIN = /^\/(?:(?:report|manual|record|pricing)(?:\/zh)?|legal\/(?:zh\/)?(?:terms|privacy|commerce))$/;
test("the posts in the repository: they build, and every link in them leads somewhere", async () => {
  const posts = Object.fromEntries(await Promise.all(BLOG_LANGS.map(async (l) => [l, toPosts(await readDocs(`docs/blog/${l}`, docVars()))]))) as Posts;
  // the app's addresses, from its page files: method/[page].ts is /app/method/<anything>
  const app = [...new Bun.Glob("**/*.{ts,tsx}").scanSync("web/pages")].map((f) => new RegExp(`^/app/${f.replace(/\.tsx?$/, "").replace(/\[\w+\]/g, "[^/]+")}$`.replace(/\/index\$$/, "$")));
  for (const l of BLOG_LANGS) for (const p of posts[l]) {
    for (const [, href] of markdown(p.text, { dropTitle: true }).html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      const at = `${l}/${p.file}: ${href}`, path = href.split(/[?#]/)[0];
      if (/^(https?:|mailto:|#)/.test(href)) continue;
      if (path.startsWith("../img/")) expect(existsSync(`docs/blog/${path.slice(3)}`), at).toBe(true);
      else if (path.endsWith(".md") && !path.startsWith("/")) expect(posts[l].some((x) => `./${x.file}` === path), at).toBe(true);
      else expect(path === "/" || PLAIN.test(path) || app.some((r) => r.test(path)), at).toBe(true);
    }
  }
});

describe("the Worker", () => {
  const built = blogFiles(tpl, landing, sample);
  const ASSETS = { fetch: async (r: Request) => { const f = built[new URL(r.url).pathname.replace("/blog/", "")]; return f ? new Response(f, { headers: { "Content-Type": "text/plain" } }) : new Response("shell", { headers: { "Content-Type": "text/html" } }); } } as unknown as Fetcher;
  const get = (path: string) => worker.fetch!(new Request("https://x.test" + path) as never, { ASSETS } as Env, {} as never);
  test("serves pages as HTML with the site's own address in them", async () => {
    for (const [p, has] of [["/blog", "<h1>Blog</h1>"], ["/blog/zh", "<h1>博客</h1>"], ["/blog/old", "<h1>Old</h1>"], ["/blog/zh/old", "<h1>旧文</h1>"]]) {
      const r = await get(p), text = await r.text();
      expect(r.headers.get("Content-Type")).toStartWith("text/html");
      expect(text).toContain(has);
      expect(text).toContain(`<link rel="canonical" href="https://x.test${p}">`);
      expect(text).toContain(`property="og:image" content="https://x.test/icons/share${p.startsWith("/blog/zh") ? "-zh" : ""}.png"`);
      expect(text).not.toContain(ORIGIN);
    }
    expect((await get("/blog/feed.xml")).headers.get("Content-Type")).toStartWith("application/atom+xml");
  });
  test("a missing post is a 404, a slash at the end leads to the page", async () => {
    for (const p of ["/blog/nobody", "/blog/index", "/blog/feed", "/blog/zh/new", "/blog/en", "/blogs"]) expect((await get(p)).status, p).toBe(404);
    const r = await get("/blog/zh/");
    expect([r.status, r.headers.get("Location")]).toEqual([301, "https://x.test/blog/zh"]);
  });
  test("the sitemap lists the posts", () => {
    const m = sitemap([], [], blogUrls(sample));
    expect(m).toContain(`<loc>${ORIGIN}/blog/new</loc><lastmod>2026-12-21</lastmod>`);
    expect(m).toContain(`<loc>${ORIGIN}/blog/zh/old</loc>`);
  });
  test("the address decides the file", () => expect(blogFile("/blog/zh/feed.xml")?.file).toBe("/blog/zh/feed.txt"));
});
