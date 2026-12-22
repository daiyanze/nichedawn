/**
 * The build-time half of a docs section: a folder of Markdown files in the repository becomes files the site
 * serves, and the browser draws them with markdown.ts. Runs in Bun or Node (not in the browser).
 *
 *   docs/guide/en/01-start.md       one page; "01-" orders it and is not part of its address (start)
 *   docs/guide/zh/01-start.md       the same page in another language: same file names in every language
 *
 * Each file starts with front matter: title (the page and the side list), group (pages with the same group are
 * listed under it, in file order) and description (one line, for search and the tab). {{name}} anywhere in the
 * text is replaced from vars, so numbers can come from the code and never drift; a name vars lacks fails the
 * build, so a typo cannot reach the page.
 *
 *   await writeDocs({ src: "docs/guide", out: "public/docs", vars })
 *
 * writes public/docs/<lang>/<slug>.md (filled in, served as it is: a link an agent can read) and
 * public/docs/<lang>/index.json, the list of pages: [{ slug, title, group, description, file }].
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { frontMatter, ORDER, type DocEntry } from "./markdown";
export { docHref, type DocEntry } from "./markdown";

export interface DocFile extends DocEntry { text: string }

/** "01-start.md" is start, "2026-12-22-start.md" too; null when the file is not a page (not .md, or a name starting with _ or .). */
export function slugOf(file: string): string | null {
  if (!file.endsWith(".md") || /^[_.]/.test(file)) return null;
  return file.slice(0, -3).replace(ORDER, "");
}

/** {{name}} replaced from vars. Throws on a name vars does not have, naming the file. \{{ keeps the braces. */
export function fillVars(text: string, vars: Record<string, string | number>, file = "") {
  return text.replace(/(\\?)\{\{\s*([\w.]+)\s*\}\}/g, (all, bs: string, name: string) => {
    if (bs) return all.slice(1);
    if (!(name in vars)) throw new Error(`${file}: {{${name}}} is not a known value`);
    return String(vars[name]);
  });
}

/** Every page of one language folder, in file order, filled in. */
export async function readDocs(dir: string, vars: Record<string, string | number> = {}): Promise<DocFile[]> {
  const files = (await readdir(dir)).filter((f) => slugOf(f) !== null).sort();
  const seen = new Set<string>();
  return Promise.all(files.map(async (f) => {
    const slug = slugOf(f)!;
    if (seen.has(slug)) throw new Error(`${join(dir, f)}: another file is also ${slug}`);
    seen.add(slug);
    const text = fillVars(await readFile(join(dir, f), "utf8"), vars, join(dir, f));
    const { meta } = frontMatter(text);
    if (!meta.title) throw new Error(`${join(dir, f)}: the front matter has no title`);
    return { slug, file: f, text, title: meta.title, group: meta.group ?? "", description: meta.description ?? "" };
  }));
}

/** Every language folder under src into out. Returns the pages of each language. */
export async function writeDocs(o: { src: string; out: string; vars?: Record<string, string | number> }): Promise<Record<string, DocEntry[]>> {
  const langs = (await readdir(o.src, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  const all: Record<string, DocEntry[]> = {};
  for (const lang of langs) {
    const docs = await readDocs(join(o.src, lang), o.vars);
    await mkdir(join(o.out, lang), { recursive: true });
    await Promise.all(docs.map((d) => writeFile(join(o.out, lang, `${d.slug}.md`), d.text)));
    all[lang] = docs.map(({ text: _, ...entry }) => entry);
    await writeFile(join(o.out, lang, "index.json"), JSON.stringify(all[lang]));
  }
  return all;
}

