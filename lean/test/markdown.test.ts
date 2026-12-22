import { describe, expect, test } from "bun:test";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { docHref, frontMatter, inline, markdown, slugify } from "../markdown";
import { fillVars, slugOf, writeDocs } from "../docs";

describe("markdown", () => {
  test("front matter, title and the headings list", () => {
    const d = markdown("---\ntitle: \"Hi: there\"\ngroup: Start\n---\n# Page\n\n## One\n\n### Two {#own}\n\n## One\n", { dropTitle: true });
    expect(d.meta).toEqual({ title: "Hi: there", group: "Start" });
    expect(d.title).toBe("Hi: there");
    expect(d.html).not.toContain("<h1");
    expect(d.toc).toEqual([{ level: 2, id: "one", text: "One" }, { level: 3, id: "own", text: "Two" }, { level: 2, id: "one-1", text: "One" }]);
    expect(markdown("# Only *heading*").title).toBe("Only heading");
    expect(frontMatter("no front matter").meta).toEqual({});
  });

  test("ids keep letters of any script", () => {
    expect(slugify("数据从哪来")).toBe("数据从哪来");
    expect(slugify("What a term is?")).toBe("what-a-term-is");
  });

  test("inline marks", () => {
    expect(inline("**b** *i* _i_ ~~s~~ `a < b` snake_case_word")).toBe("<strong>b</strong> <em>i</em> <em>i</em> <del>s</del> <code>a &lt; b</code> snake_case_word");
    expect(inline("[x](/a \"T\") ![p](/p.png) <https://e.com>")).toBe('<a href="/a" title="T">x</a> <img src="/p.png" alt="p" loading="lazy"> <a href="https://e.com">https://e.com</a>');
    expect(inline("\\*not em\\* and [`code`](#c)")).toBe('*not em* and <a href="#c"><code>code</code></a>');
    expect(inline("one  \ntwo")).toBe("one<br>\ntwo");
  });

  test("only a few tags are kept, and no unsafe link", () => {
    expect(inline("<kbd>G</kbd> <script>x</script> <b onclick=x>")).toBe("<kbd>G</kbd> &lt;script&gt;x&lt;/script&gt; &lt;b onclick=x&gt;");
    expect(inline("[a](javascript:alert)")).toBe('<a href="#">a</a>');
    expect(inline('[a](/x" onmouseover="y)')).not.toContain('" onmouseover');
  });

  test("lists, nested and ordered, and ticks", () => {
    expect(markdown("- a\n- b\n  - c\n  - d\n- e").html).toBe("<ul><li>a</li><li>b\n<ul><li>c</li><li>d</li></ul></li><li>e</li></ul>");
    expect(markdown("3. x\n4. y").html).toBe('<ol start="3"><li>x</li><li>y</li></ol>');
    expect(markdown("- [x] done\n- [ ] not").html).toBe('<ul><li class="md-task"><input type="checkbox" disabled checked> done</li><li class="md-task"><input type="checkbox" disabled> not</li></ul>');
    expect(markdown("- a\n\n- b").html).toBe("<ul><li><p>a</p></li><li><p>b</p></li></ul>");
  });

  test("tables, code, quotes and alerts", () => {
    expect(markdown("| a | b |\n| :-- | --: |\n| `x|y` | 2 |").html).toBe('<div class="md-table"><table><thead><tr><th style="text-align:left">a</th><th style="text-align:right">b</th></tr></thead><tbody><tr><td style="text-align:left"><code>x|y</code></td><td style="text-align:right">2</td></tr></tbody></table></div>');
    expect(markdown("```ts\nlet a = <b>;\n```").html).toBe('<pre><code class="language-ts">let a = &lt;b&gt;;</code></pre>');
    expect(markdown("> hi\n> there").html).toBe("<blockquote><p>hi\nthere</p></blockquote>");
    expect(markdown("> [!WARNING]\n> careful").html).toBe('<div class="md-alert md-warning" role="note"><p class="md-alert-title">Warning</p><p>careful</p></div>');
    expect(markdown("a\n\n---\n\nb").html).toBe("<p>a</p>\n<hr>\n<p>b</p>");
  });

  test("a paragraph ends where another block starts", () => {
    expect(markdown("text\n- item").html).toBe("<p>text</p>\n<ul><li>item</li></ul>");
    expect(markdown("text\n## Head").html).toBe('<p>text</p>\n<h2 id="head">Head</h2>');
  });

  test("links to other pages of a docs folder", () => {
    expect(docHref("./02-terms.md#x", "/method")).toBe("/method/terms#x");
    expect(docHref("verdict.md", "/method")).toBe("/method/verdict");
    expect(docHref("./2026-12-22-verdict.md", "/blog")).toBe("/blog/verdict");
    expect(docHref("/terms", "/method")).toBe("/terms");
    expect(markdown("[t](./03-x.md)", { link: (h) => docHref(h, "/g") }).html).toBe('<p><a href="/g/x">t</a></p>');
  });
});

describe("docs folder", () => {
  test("names, values and what the build writes", async () => {
    expect(slugOf("01-start.md")).toBe("start");
    expect(slugOf("2026-12-22-start.md")).toBe("start");
    expect(slugOf("_draft.md")).toBeNull();
    expect(slugOf("x.txt")).toBeNull();
    expect(fillVars("{{a}} and \\{{b}}", { a: 1 })).toBe("1 and {{b}}");
    expect(() => fillVars("{{nope}}", {}, "f.md")).toThrow("f.md: {{nope}} is not a known value");

    const dir = await mkdtemp(join(tmpdir(), "lean-docs-"));
    await mkdir(join(dir, "src/en"), { recursive: true });
    await writeFile(join(dir, "src/en/02-b.md"), "---\ntitle: B\ngroup: G\n---\n{{n}} users");
    await writeFile(join(dir, "src/en/01-a.md"), "---\ntitle: A\ndescription: first\n---\nhi");
    const out = await writeDocs({ src: join(dir, "src"), out: join(dir, "out"), vars: { n: "1,000" } });
    expect(out.en.map((d) => d.slug)).toEqual(["a", "b"]);
    expect(JSON.parse(await readFile(join(dir, "out/en/index.json"), "utf8"))[0]).toEqual({ slug: "a", title: "A", group: "", description: "first", file: "01-a.md" });
    expect(await readFile(join(dir, "out/en/b.md"), "utf8")).toContain("1,000 users");
  });
});
