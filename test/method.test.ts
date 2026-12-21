// The Method guide (docs/guide/<lang>/*.md): the same pages in every language, every {{value}} known, and the
// thresholds shown are the ones the code uses.
import { describe, expect, test } from "bun:test";
import { readdir } from "node:fs/promises";
import { JUDGE, SCAN, USER_AGENT } from "../src/config";
import { readDocs } from "../lean/docs";
import { markdown } from "../lean/markdown";
import { docVars, OLD_ANCHORS } from "../web/lib/docvars";

const LANGS = ["en", "zh"];
const pages = (l: string) => readDocs(`docs/guide/${l}`, docVars());

describe("method guide", () => {
  test("every language has the same pages, in the same order and groups", async () => {
    expect((await readdir("docs/guide")).sort()).toEqual(LANGS);
    const [en, zh] = await Promise.all(LANGS.map(pages));
    expect(zh.map((d) => d.file)).toEqual(en.map((d) => d.file));
    // a group starts at the same page in both
    const starts = (ds: typeof en) => ds.map((d, i) => i === 0 || d.group !== ds[i - 1].group);
    expect(starts(zh)).toEqual(starts(en));
  });

  test("the thresholds shown are the ones in the code", async () => {
    for (const l of LANGS) {
      const all = (await pages(l)).map((d) => d.text).join("\n");
      expect(all).toContain(USER_AGENT);
      expect(all).toContain(JUDGE.takenUsers.toLocaleString("en-US"));
      expect(all).toContain(String(SCAN.matchCap));
      expect(all).toContain(String(JUDGE.lateDays));
      expect(all).not.toContain("{{");
    }
  });

  test("links between pages and to anchors point at something", async () => {
    for (const l of LANGS) {
      const docs = await pages(l);
      const ids = new Map(docs.map((d) => [d.slug, new Set([...markdown(d.text).html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]))]));
      for (const d of docs)
        for (const [, slug, id] of d.text.matchAll(/\]\(\.\/(?:\d+-)?([\w-]+)\.md(?:#([\w-]+))?\)/g)) {
          expect(ids.has(slug), `${l}/${d.file} links to ${slug}`).toBe(true);
          if (id) expect(ids.get(slug)!.has(id), `${l}/${d.file} links to ${slug}#${id}`).toBe(true);
        }
      // the old one-page sections (/method#removal) still land somewhere real
      for (const to of Object.values(OLD_ANCHORS)) {
        const [slug, id] = to.split("#");
        expect(ids.has(slug)).toBe(true);
        if (id) expect(ids.get(slug)!.has(id), `${l}: ${to}`).toBe(true);
      }
    }
  });
});
