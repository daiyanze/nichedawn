/**
 * The blog (/blog): Markdown files in docs/blog/<lang>/ made into plain HTML pages by the build, the way the User
 * Manual's pages are written, so a search engine reads them without running anything. No files are read here:
 * scripts/build.ts reads the posts (lean/docs.ts) and writes what this file returns.
 *
 *   docs/blog/en/2026-12-22-reading-the-store.md   /blog/reading-the-store
 *   docs/blog/zh/2026-12-22-reading-the-store.md   /blog/zh/reading-the-store, the same post in Chinese
 *
 * The date in the file name is the day it was published. Front matter: title, description, and updated (a day) when
 * a post was changed later. A post may exist in one language only. A file whose name starts with "_" is a draft.
 */
import { html, raw, type Raw } from "../lean/html";
import { lookoutsSvg } from "./landing";
import { docHref, frontMatter, markdown } from "../lean/markdown";
import type { DocFile } from "../lean/docs";
import { shareHead } from "./share";
import { ORIGIN } from "./summary";
import { zhHref } from "../web/lib/twins";
import { zh } from "../web/shell/zh";

export type BlogLang = "en" | "zh";
export const BLOG = "/blog";
export const BLOG_LANGS: BlogLang[] = ["en", "zh"];
const REPO = "https://github.com/daiyanze/nichedawn/blob/main/docs/blog";
export const TAG = { en: "en", zh: "zh-CN" };

export interface Post extends DocFile { day: string; updated: string }
export type Posts = Record<BlogLang, Post[]>;

/** A page of the site that is no post but stands in the blog's list and feed among them (the yearly report). */
export interface Listed { day: string; path: string; title: string; description: string }

const WORDS = {
  en: { blog: "Blog", lede: "How Nichedawn works and what the daily scan of the Chrome Web Store shows", none: "Nothing here yet", updated: "Updated", md: "Markdown", edit: "Edit on GitHub", newer: "Newer", older: "Older", more: "More posts", all: "All posts", feed: "Atom feed" },
  zh: { blog: "博客", lede: "Nichedawn 怎么运作，以及每天扫描 Chrome 应用商店看到了什么", none: "还没有文章", updated: "更新于", md: "Markdown", edit: "在 GitHub 上编辑", newer: "较新", older: "较早", more: "更多文章", all: "全部文章", feed: "Atom 订阅源" },
};

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toJSON()?.slice(0, 10) === s;
/** Names under /blog that are not posts. */
const TAKEN = new Set(["en", "zh", "img", "index", "feed"]);

/** One language's files as posts, newest first. Throws on a file name without a day, naming the file. */
export function toPosts(files: DocFile[]): Post[] {
  return files.map((f) => {
    const day = f.file.slice(0, 10), updated = frontMatter(f.text).meta.updated ?? "";
    if (!isDay(day)) throw new Error(`docs/blog: ${f.file} has to start with the day it was published, as in 2026-12-22-a-name.md`);
    if (updated && !isDay(updated)) throw new Error(`docs/blog: ${f.file}: updated is not a day (2026-12-22)`);
    if (TAKEN.has(f.slug)) throw new Error(`docs/blog: ${f.file}: /blog/${f.slug} is not free for a post`);
    if (!f.description) throw new Error(`docs/blog: ${f.file}: the front matter has no description`);
    return { ...f, day, updated };
  }).sort((a, b) => (a.file < b.file ? 1 : -1));
}

/** The address of a post, or of the list with no slug. English has the short one. */
export const blogPath = (lang: BlogLang, slug = "") => BLOG + (lang === "en" ? "" : `/${lang}`) + (slug && `/${slug}`);

/** A link or an image as a post writes it, from its file ("./2026-12-22-x.md", "../img/x.png"), as the site's address. */
const link = (lang: BlogLang) => (href: string) => (href.startsWith("../img/") ? BLOG + href.slice(2) : docHref(href, blogPath(lang)));

/** The landing page's bar and footer, so the site has one of each; for Chinese put through the phrase table here. */
export function frame(landing: string, lang: BlogLang): { header: string; footer: string } {
  const cut = (re: RegExp, what: string) => {
    const m = landing.match(re);
    if (!m) throw new Error(`web/landing/index.html: no ${what} for the blog's pages`);
    return lang === "en" ? m[0] : m[0]
      .replace(/>([^<>]*\p{L}[^<>]*)</gu, (all, t: string) => { const to = zh(t.trim()); return to === null ? all : `>${to}<`; })
      .replace(/ (aria-label|title)="([^"]+)"/g, (all, a: string, t: string) => { const to = zh(t); return to === null ? all : ` ${a}="${to}"`; })
      .replace(/ href="([^"]+)"/g, (_, h: string) => ` href="${zhHref(h)}"`);
  };
  return { header: cut(/<header class="lptop[^"]*">[\s\S]*?<\/header>/, "header").replace('class="lptop lpnight"', 'class="lptop"'), footer: cut(/<footer class="foot">[\s\S]*?<\/footer>/, "footer").replace("{{lookouts}}", lookoutsSvg) };
}

interface Page { lang: BlogLang; path: string; title: string; description: string; main: Raw; head: Raw; alternates: Partial<Record<BlogLang, string>>; /** room for columns beside the text (the manual) */ wide?: boolean; /** the picture a shared link shows, when it is not the site's own */ image?: { path: string; alt: string }; /** stands at addresses that name nothing (lost.ts): it has none of its own to give */ lost?: boolean }

/** Facts about a page for search engines, as a script tag (schema.org). */
export const jsonLd = (ld: object): Raw => raw(`<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`);

/** The link of the bar a page belongs to, marked: "page" on its list, "true" below it. */
const here = (header: string, path: string) => header.replace(/<a href="(\/(?:blog|manual|record|report)(?:\/zh)?|\/(?:zh)?#pricing)">/g, (a, root: string) =>
  // the bar leads to the prices on the landing page; the page with all of them is a page below that
  root.endsWith("#pricing") ? (/^\/pricing(\/zh)?$/.test(path) ? a.replace(">", ' aria-current="true">') : a) : (path === root || (path.startsWith(`${root}/`) && !path.startsWith(`${root}/zh`)) ? a.replace(">", ` aria-current="${path === root ? "page" : "true"}">`) : a));

/** One page, of the blog or of legal.ts, manual.ts, recordpage.ts, report.ts and yearpage.ts: the template (web/blog/index.html) with everything filled in. ORIGIN stands for the site's address, which the Worker knows. */
export function page(tpl: string, landing: string, p: Page): string {
  const other = BLOG_LANGS.filter((l) => p.alternates[l]);
  const { header, footer } = frame(landing, p.lang);
  const fill: Record<string, string> = {
    lang: TAG[p.lang], header: here(header, p.path), footer, main: p.main.value, cls: p.wide ? "bg wide" : "bg",
    // where the language menu leads: this page in the other language, or that language's list
    goto: JSON.stringify(Object.fromEntries(BLOG_LANGS.map((l) => [l, p.alternates[l] ?? blogPath(l)]))).replace(/"/g, "&quot;"),
    head: p.lost ? html`<title>${p.title}</title>
<meta name="description" content="${p.description}">
${p.head}`.value : html`<title>${p.title}</title>
<meta name="description" content="${p.description}">
<meta property="og:title" content="${p.title}">
<meta property="og:description" content="${p.description}">
<meta property="og:url" content="${ORIGIN + p.path}">
${shareHead(p.lang, ORIGIN, p.image)}<link rel="canonical" href="${ORIGIN + p.path}">
${other.length > 1 ? other.map((l) => html`<link rel="alternate" hreflang="${TAG[l]}" href="${ORIGIN + p.alternates[l]!}">
`) : null}${other.length > 1 && html`<link rel="alternate" hreflang="x-default" href="${ORIGIN + p.alternates.en!}">
`}${p.path.startsWith(BLOG) ? html`<link rel="alternate" type="application/atom+xml" title="Nichedawn ${WORDS[p.lang].blog}" href="${blogPath(p.lang)}/feed.xml">
` : null}${p.head}`.value,
  };
  return tpl.replace(/\{\{(\w+)\}\}/g, (all, k: string) => fill[k] ?? all);
}

export const time = (day: string) => html`<time datetime="${day}">${day}</time>`;

/** Posts and listed pages in one list, newest first; a listed page stands above the posts of its day. */
const entries = (posts: Posts, lang: BlogLang, also: Listed[]): (Listed & { post?: Post })[] =>
  [...also, ...posts[lang].map((p) => ({ day: p.day, path: blogPath(lang, p.slug), title: p.title, description: p.description, post: p }))].sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));

function listPage(tpl: string, landing: string, posts: Posts, lang: BlogLang, also: Listed[]): string {
  const w = WORDS[lang], list = entries(posts, lang, also);
  return page(tpl, landing, {
    lang, path: blogPath(lang), title: `${w.blog} | Nichedawn`, description: w.lede, alternates: { en: blogPath("en"), zh: blogPath("zh") },
    head: html`<meta property="og:type" content="website">`,
    main: html`<header class="bghead"><h1>${w.blog}</h1><p>${w.lede}</p></header>
${list.length ? html`<ul class="bglist">${list.map((p) => html`<li>${time(p.day)}<div><h2><a href="${p.path}">${p.title}</a></h2><p>${p.description}</p></div></li>`)}</ul>` : html`<p class="bgnone">${w.none}</p>`}
<p class="bgfeed"><a href="${blogPath(lang)}/feed.xml">${w.feed}</a></p>`,
  });
}

function postPage(tpl: string, landing: string, posts: Posts, lang: BlogLang, i: number): string {
  const w = WORDS[lang], p = posts[lang][i], newer = posts[lang][i - 1], older = posts[lang][i + 1];
  const path = blogPath(lang, p.slug), has = (l: BlogLang) => posts[l].some((x) => x.slug === p.slug);
  const ld = {
    "@context": "https://schema.org", "@type": "BlogPosting", headline: p.title, description: p.description, inLanguage: TAG[lang],
    datePublished: p.day, dateModified: p.updated || p.day, mainEntityOfPage: ORIGIN + path,
    author: { "@type": "Organization", name: "Nichedawn", url: `${ORIGIN}/` }, publisher: { "@type": "Organization", name: "Nichedawn", url: `${ORIGIN}/` },
  };
  const step = (x: Post | undefined, label: string, cls: string) => (x ? html`<a class="${cls}" href="${blogPath(lang, x.slug)}"><span>${label}</span>${x.title}</a>` : html`<i></i>`);
  return page(tpl, landing, {
    lang, path, title: `${p.title} | Nichedawn`, description: p.description,
    alternates: Object.fromEntries(BLOG_LANGS.filter(has).map((l) => [l, blogPath(l, p.slug)])),
    head: html`<meta property="og:type" content="article">
<meta property="article:published_time" content="${p.day}">
${jsonLd(ld)}`,
    main: html`<article class="bgpost">
<header class="bghead"><h1>${p.title}</h1><p>${p.description}</p>
<p class="bgfacts">${time(p.day)}${p.updated && html`<span>${w.updated} ${time(p.updated)}</span>`}</p></header>
<div class="md">${raw(markdown(p.text, { dropTitle: true, link: link(lang) }).html)}</div>
<div id="postad"></div>
<footer class="bgend"><p class="bgfacts"><a href="${blogPath(lang)}">${w.all}</a><a href="${BLOG}/${lang}/${p.slug}.md">${w.md}</a><a href="${REPO}/${lang}/${p.file}">${w.edit}</a></p>
${newer || older ? html`<nav class="docpager" aria-label="${w.more}">${step(newer, w.newer, "prev")}${step(older, w.older, "next")}</nav>` : null}</footer>
</article>`,
  });
}

/** The Atom feed of one language: every post with its whole text. */
export function blogFeed(posts: Posts, lang: BlogLang, also: Listed[] = []): string {
  const at = (day: string) => `${day}T00:00:00Z`, list = entries(posts, lang, also), self = ORIGIN + blogPath(lang);
  // a reader shows the text away from the site, where an address from the root leads nowhere
  const body = (p: Post) => markdown(p.text, { dropTitle: true, link: link(lang) }).html.replace(/(<(?:a|img) (?:href|src)=")\//g, `$1${ORIGIN}/`);
  const newest = list.map((p) => p.post?.updated || p.day).sort().pop();
  return html`${raw('<?xml version="1.0" encoding="utf-8"?>')}
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${TAG[lang]}"><title>Nichedawn ${WORDS[lang].blog}</title><id>${self}/feed.xml</id>
<link rel="self" href="${self}/feed.xml"/><link href="${self}"/><author><name>Nichedawn</name></author>
<updated>${newest ? at(newest) : "1970-01-01T00:00:00Z"}</updated>
${list.map((p) => html`<entry><id>${ORIGIN}${p.path}</id><title>${p.title}</title><published>${at(p.day)}</published><updated>${at(p.post?.updated || p.day)}</updated><link href="${ORIGIN}${p.path}"/><summary>${p.description}</summary>${p.post && html`<content type="html">${body(p.post)}</content>`}</entry>
`)}</feed>
`.value;
}

/**
 * Everything the build writes for the blog, by its place under public/blog/. Pages are kept as .txt: the asset store
 * redirects .html names and answers a missing one with the app shell, and the Worker has to tell a missing post.
 */
export function blogFiles(tpl: string, landing: string, posts: Posts, also: Partial<Record<BlogLang, Listed[]>> = {}): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of BLOG_LANGS) {
    out[`${l}/index.txt`] = listPage(tpl, landing, posts, l, also[l] ?? []);
    out[`${l}/feed.txt`] = blogFeed(posts, l, also[l]);
    posts[l].forEach((p, i) => { out[`${l}/${p.slug}.txt`] = postPage(tpl, landing, posts, l, i); out[`${l}/${p.slug}.md`] = p.text; });
  }
  return out;
}

/** The blog's addresses for the sitemap; a list changed when its newest post did. */
export const blogUrls = (posts: Posts): { path: string; day?: string }[] =>
  BLOG_LANGS.flatMap((l) => (posts[l].length ? [{ path: blogPath(l), day: posts[l][0].day }, ...posts[l].map((p) => ({ path: blogPath(l, p.slug), day: p.updated || p.day }))] : []));

/** The file under public/ that answers an address of the blog, or null when the address is no page or feed of it. */
export function blogFile(pathname: string): { file: string; type: string } | null {
  const m = pathname.match(/^\/blog(?:\/(zh))?(?:\/([\w-]+|feed\.xml))?$/);
  if (!m || (m[2] && TAKEN.has(m[2]))) return null;
  const feed = m[2] === "feed.xml";
  return { file: `${BLOG}/${m[1] ?? "en"}/${feed ? "feed" : m[2] ?? "index"}.txt`, type: feed ? "application/atom+xml; charset=utf-8" : "text/html; charset=utf-8" };
}
