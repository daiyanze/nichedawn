/**
 * The terms of use and the privacy policy (/legal/terms, /legal/privacy, and /legal/zh/... in Chinese): Markdown files in
 * docs/legal/<lang>/ made into plain HTML pages by the build, in the blog's page frame (blog.ts). Plain, because Google asks
 * for a policy page that reads without a script before it lets people log in with their Google account.
 *
 * commerce is what Japanese law wants said about whoever sells something (Pro, pro.ts). Stripe asks for it too. Its first part is in
 * Japanese in both languages.
 *
 * Single days of Pro and credits are each sold or not (/app/admin/pro), and no page speaks of what is not. So a line in these files can
 * begin with <!--day--> or <!--credits-->, for while that is sold, <!--no-day--> or <!--no-credits-->, for while it is not, or two of
 * them, <!--day no-credits-->, for when both hold. The build writes a page for each of the four cases (soldName), and the Worker chooses.
 *
 * They are not at /terms: the app's own links write its keyword page that way (/app/terms).
 */
import { html, raw } from "../lean/html";
import { frontMatter, markdown } from "../lean/markdown";
import type { DocFile } from "../lean/docs";
import { BLOG_LANGS, page, time, type BlogLang } from "./blog";

export const LEGAL = "/legal";
export const LEGAL_PAGES = ["terms", "privacy", "commerce"] as const;
export type Legal = Record<BlogLang, DocFile[]>;

const UPDATED = { en: "Last changed on", zh: "最后修改：" };

export const legalPath = (lang: BlogLang, slug: string) => `${LEGAL}${lang === "en" ? "" : `/${lang}`}/${slug}`;

export interface Sold { day: boolean; credits: boolean }
export const SOLD: Sold[] = [false, true].flatMap((day) => [false, true].map((credits) => ({ day, credits })));
const soldName = (s: Sold) => `${s.day ? "-day" : ""}${s.credits ? "-credits" : ""}`;

/** A file as it reads while these are sold. */
export function legalText(text: string, sold: Sold): string {
  return text.split("\n").flatMap((l) => {
    const m = l.match(/^<!--((?:no-)?(?:day|credits)(?: (?:no-)?(?:day|credits))*)-->/);
    return !m ? [l] : m[1].split(" ").every((w) => (w.startsWith("no-") ? !sold[w.slice(3) as keyof Sold] : sold[w as keyof Sold])) ? [l.slice(m[0].length)] : [];
  }).join("\n");
}

/** What the build writes, by its place under public/legal/. Kept as .txt for the same reason as the blog's pages. */
export function legalFiles(tpl: string, landing: string, docs: Legal): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of BLOG_LANGS) for (const slug of LEGAL_PAGES) for (const sold of SOLD) {
    const d = docs[l].find((x) => x.slug === slug), text = d ? legalText(d.text, sold) : "", { updated: day, description = "" } = frontMatter(text).meta;
    if (!d || !day) throw new Error(`docs/legal/${l}/${slug}.md: ${d ? "the front matter has no updated day" : "missing"}`);
    out[`${l}/${slug}${soldName(sold)}.txt`] = page(tpl, landing, {
      lang: l, path: legalPath(l, slug), title: `${d.title} | Nichedawn`, description,
      alternates: { en: legalPath("en", slug), zh: legalPath("zh", slug) },
      head: html`<meta property="og:type" content="website">`,
      main: html`<article class="bgpost${slug === "commerce" && " law"}">
<header class="bghead"><h1>${d.title}</h1><p>${description}</p>
<p class="bgfacts"><span>${UPDATED[l]}${l === "en" && " "}${time(day)}</span></p></header>
<div class="md">${raw(markdown(text).html)}</div>
</article>`,
    });
  }
  return out;
}

/** Their addresses for the sitemap. */
export const legalUrls = (docs: Legal): { path: string; day?: string }[] =>
  BLOG_LANGS.flatMap((l) => docs[l].map((d) => ({ path: legalPath(l, d.slug), day: frontMatter(legalText(d.text, { day: true, credits: false })).meta.updated })));

/** The file under public/ that answers an address, or null when it is neither page. */
export function legalFile(pathname: string, sold: Sold): string | null {
  const m = pathname.match(/^\/legal(?:\/(zh))?\/(terms|privacy|commerce)$/);
  return m && `${LEGAL}/${m[1] ?? "en"}/${m[2]}${soldName(sold)}.txt`;
}
