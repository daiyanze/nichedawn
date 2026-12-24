/**
 * The User Manual as plain pages (/manual, /manual/<page>, and /manual/zh/... in Chinese), for readers who come from a
 * search engine or an AI answer: the same Markdown the app draws at /app/method (docs/guide/<lang>/, web/components/docs.ts), made
 * into HTML by the build in the blog's page frame (blog.ts). This is the address search engines are given; the app's
 * pages name it as theirs (index.ts, publicTwin).
 */
import { html, raw } from "../lean/html";
import type { DocFile } from "../lean/docs";
import { docHref, markdown } from "../lean/markdown";
import { zhHref } from "../web/lib/twins";
import { BLOG_LANGS, jsonLd, page, TAG, type BlogLang } from "./blog";
import { APP } from "./config";
import { bySwitch } from "./switches";
import { ORIGIN } from "./summary";

export const MANUAL = "/manual";
export type Manual = Record<BlogLang, DocFile[]>;
const REPO = "https://github.com/daiyanze/nichedawn/blob/main/docs/guide";

const WORDS = {
  en: { name: "User Manual", lede: "How Nichedawn finds new keywords in the Chrome Web Store, how it decides between Build now, Watch and Skip, and how to use each page", pages: "User Manual pages", toc: "On this page", prev: "Previous", next: "Next", more: "Previous and next page", md: "Markdown", edit: "Edit on GitHub", app: "Open in the app" },
  zh: { name: "说明书", lede: "Nichedawn 怎么在 Chrome 应用商店里找新关键词，怎么决定“现在做”“观察”还是“跳过”，以及每个页面怎么用", pages: "说明书目录", toc: "本页内容", prev: "上一页", next: "下一页", more: "上一页和下一页", md: "Markdown", edit: "在 GitHub 上编辑", app: "在应用里打开" },
};

/** The address of a page, or of the list with no slug. */
export const manualPath = (lang: BlogLang, slug = "") => MANUAL + (lang === "en" ? "" : `/${lang}`) + (slug && `/${slug}`);

/** Pages of the app that are also plain pages: a link in the manual leads to those, since they read without a login. */
const PLAIN = new Set(["/record", "/feed.xml"]);

/** A link as the manual writes it (another page's file, or a page of the app from the app's root) as the site's address. */
export const manualLink = (lang: BlogLang) => (href: string): string => {
  const h = docHref(href, manualPath(lang));
  if (h !== href || !h.startsWith("/")) return h;
  const path = h.replace(/[?#].*$/, "");
  if (PLAIN.has(path)) return lang === "zh" ? zhHref(h) : h;
  return APP + (h === "/" ? "" : h);
};

const groupsOf = (docs: DocFile[]) => {
  const groups: [string, DocFile[]][] = [];
  for (const d of docs) {
    const g = groups.find((x) => x[0] === d.group);
    if (g) g[1].push(d); else groups.push([d.group, [d]]);
  }
  return groups;
};
const both = (slug = "") => ({ en: manualPath("en", slug), zh: manualPath("zh", slug) });

function listPage(tpl: string, landing: string, docs: DocFile[], lang: BlogLang): string {
  const w = WORDS[lang];
  return page(tpl, landing, {
    lang, path: manualPath(lang), title: `${w.name} | Nichedawn`, description: w.lede, alternates: both(),
    head: html`<meta property="og:type" content="website">`,
    main: html`<header class="bghead"><h1>${w.name}</h1><p>${w.lede}</p></header>
${groupsOf(docs).map(([g, ds]) => html`<section class="mngroup"><h2>${g}</h2><ul>${ds.map((d) => html`<li><a href="${manualPath(lang, d.slug)}">${d.title}</a><p>${d.description}</p></li>`)}</ul></section>
`)}`,
  });
}

function docPage(tpl: string, landing: string, docs: DocFile[], lang: BlogLang, i: number): string {
  const w = WORDS[lang], d = docs[i], prev = docs[i - 1], next = docs[i + 1], path = manualPath(lang, d.slug);
  // with everything running; the titles keep their marks for the Worker, but not where a program reads them
  const [text, toc] = written(lang, bySwitch(d.text, []));
  const step = (x: DocFile | undefined, label: string, cls: string) => (x ? html`<a class="${cls}" href="${manualPath(lang, x.slug)}"><span>${label}</span>${x.title}</a>` : html`<i></i>`);
  return page(tpl, landing, {
    lang, path, title: `${d.title} | ${w.name} | Nichedawn`, description: d.description, alternates: both(d.slug), wide: true,
    head: html`<meta property="og:type" content="article">
${jsonLd({ "@context": "https://schema.org", "@type": "TechArticle", headline: bySwitch(d.title, []), description: bySwitch(d.description, []), inLanguage: TAG[lang], mainEntityOfPage: ORIGIN + path,
    author: { "@type": "Organization", name: "Nichedawn", url: `${ORIGIN}/` }, publisher: { "@type": "Organization", name: "Nichedawn", url: `${ORIGIN}/` } })}`,
    main: html`<div class="doc">
<nav class="docnav" aria-label="${w.pages}">${groupsOf(docs).map(([g, ds]) => html`<h2>${g}</h2><ul>${ds.map((x) => html`<li><a href="${manualPath(lang, x.slug)}"${x === d ? raw(' aria-current="page"') : null}>${x.title}</a></li>`)}</ul>`)}</nav>
<article class="docmain">
<header class="dochead"><p class="docgroup"><a href="${manualPath(lang)}">${w.name}</a></p><h1>${d.title}</h1><p class="docdesc">${d.description}</p>
<p class="docacts"><a href="${APP}/method/${d.slug}">${w.app}</a><a href="/docs/${lang}/${d.slug}.md">${w.md}</a><a href="${REPO}/${lang}/${d.file}">${w.edit}</a></p></header>
${text}
<nav class="docpager" aria-label="${w.more}">${step(prev, w.prev, "prev")}${step(next, w.next, "next")}</nav>
</article>
${toc}
</div>`,
  });
}

/** The words of a page and its headings beside them. */
function written(lang: BlogLang, text: string) {
  const doc = markdown(text, { dropTitle: true, link: manualLink(lang) }), toc = doc.toc.filter((t) => t.level <= 3);
  return [html`<div class="md">${raw(doc.html)}</div>`, html`<aside class="doctoc">${toc.length ? html`<h2>${WORDS[lang].toc}</h2><ul>${toc.map((t) => html`<li class="l${t.level}"><a href="#${t.id}">${t.text}</a></li>`)}</ul>` : null}</aside>`] as const;
}
/** A finished page with its words made again from other Markdown: the Worker leaves out what is stopped (switches.ts). */
export function manualAgain(page: string, lang: BlogLang, text: string): string {
  const [words, toc] = written(lang, text);
  return page.replace(/<div class="md">[\s\S]*<\/div>(?=\n<nav class="docpager")/, () => words.value).replace(/<aside class="doctoc">[\s\S]*?<\/aside>/, () => toc.value);
}

/** What the build writes, by its place under public/manual/. Kept as .txt for the same reason as the blog's pages. */
export function manualFiles(tpl: string, landing: string, manual: Manual): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of BLOG_LANGS) {
    out[`${l}/index.txt`] = listPage(tpl, landing, manual[l], l);
    manual[l].forEach((d, i) => {
      if (d.slug === "index" || d.slug === "zh" || d.slug === "en") throw new Error(`docs/guide/${l}/${d.file}: /manual/${d.slug} is not free for a page`);
      out[`${l}/${d.slug}.txt`] = docPage(tpl, landing, manual[l], l, i);
    });
  }
  return out;
}

/** Their addresses for the sitemap. */
export const manualUrls = (manual: Manual): { path: string }[] =>
  BLOG_LANGS.flatMap((l) => [{ path: manualPath(l) }, ...manual[l].map((d) => ({ path: manualPath(l, d.slug) }))]);

/** The Markdown a page of it was made from, as the build serves it. */
export function manualSource(pathname: string): { lang: BlogLang; file: string } | null {
  const m = manualFile(pathname)?.match(/^\/manual\/(en|zh)\/([\w-]+)\.txt$/);
  return m && m[2] !== "index" ? { lang: m[1] as BlogLang, file: `/docs/${m[1]}/${m[2]}.md` } : null;
}

/** The file under public/ that answers an address, or null when the address is no page of it. */
export function manualFile(pathname: string): string | null {
  const m = pathname.match(/^\/manual(?:\/(zh))?(?:\/([\w-]+))?$/);
  return m && !["index", "en", "zh"].includes(m[2] ?? "") ? `${MANUAL}/${m[1] ?? "en"}/${m[2] ?? "index"}.txt` : null;
}
