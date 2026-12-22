/**
 * The User Manual (/method): a guide in several pages, written as Markdown in docs/guide/<lang>/ and served by the build as
 * /docs/<lang>/<slug>.md (lean/docs.ts), drawn here with lean/markdown.ts. Three columns: the guide's pages on the
 * left, the page in the middle, its headings on the right (the one being read is marked). Narrow screens keep the
 * middle only, with the pages as a row above it.
 */
import { docHref, markdown, notFound, onCleanup, rewrite, type DocEntry, type MdDoc } from "../../lean";
import { lang } from "../shell/i18n";
import { OLD_ANCHORS } from "../lib/docvars";
import { me } from "../lib/me";
import { app, esc, load, request, title } from "../lib/site";

export const BASE = "/method";
const REPO = "https://github.com/daiyanze/nichedawn/blob/main/docs/guide";

const WORDS = {
  en: { method: "User Manual", pages: "User Manual pages", toc: "On this page", prev: "Previous", next: "Next", md: "Markdown", mdTip: "This page as plain Markdown, for reading or for an agent", edit: "Edit on GitHub" },
  zh: { method: "说明书", pages: "说明书目录", toc: "本页内容", prev: "上一页", next: "下一页", md: "Markdown", mdTip: "本页的纯 Markdown 版本，可直接阅读或交给 agent", edit: "在 GitHub 上编辑" },
};

/** Text of a page, kept for the visit: going back and forth between pages reads each once. */
const texts = new Map<string, Promise<string>>();
const textOf = (url: string) => {
  let t = texts.get(url);
  if (!t) {
    t = request(url).then((r) => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.text(); });
    t.catch(() => texts.delete(url));
    texts.set(url, t);
  }
  return t;
};

/** The guide's page list in the visitor's language. */
export const docList = () => load<DocEntry[]>(`/docs/${lang}/index.json`);

/** The pages about accounts: listed once the site has a login, though their addresses always work. */
const ACCOUNT_PAGES = ["terms", "privacy"];

/** The list a link to the guide will read, fetched when the link is pointed at (the page's text is read on the click). */
export const docReads = () => [`/docs/${lang}/index.json`];

/** Draws one page of the guide; with no slug, the first one (or where an old #anchor now lives). */
export async function docPage(slug?: string) {
  const w = WORDS[lang === "zh" ? "zh" : "en"];
  const all = await docList(), list = me.peek().login === "off" && !ACCOUNT_PAGES.includes(slug ?? "") ? all.filter((d) => !ACCOUNT_PAGES.includes(d.slug)) : all;
  if (!slug) {
    const old = OLD_ANCHORS[decodeURIComponent(location.hash.slice(1))];
    const to = old ?? list[0]?.slug;
    if (!to) notFound();
    rewrite(`${BASE}/${to}`);
    slug = to.split("#")[0];
  }
  const at = list.findIndex((d) => d.slug === slug);
  if (at < 0) notFound();
  const entry = list[at];
  const doc: MdDoc = markdown(await textOf(`/docs/${lang}/${entry.slug}.md`), { dropTitle: true, link: (h) => docHref(h, BASE) });
  title(`${entry.title} | ${w.method}`);

  const groups: [string, DocEntry[]][] = [];
  for (const d of list) {
    const g = groups.find((x) => x[0] === d.group);
    if (g) g[1].push(d); else groups.push([d.group, [d]]);
  }
  const nav = groups.map(([g, ds]) => `<h2>${esc(g)}</h2><ul>${ds.map((d) =>
    `<li><a href="${BASE}/${d.slug}"${d.slug === entry.slug ? ' aria-current="page"' : ""}>${esc(d.title)}</a></li>`).join("")}</ul>`).join("");
  const prev = list[at - 1], next = list[at + 1];
  const pager = `<nav class="docpager" aria-label="${w.prev} / ${w.next}">${prev ? `<a class="prev" href="${BASE}/${prev.slug}"><span>${w.prev}</span>${esc(prev.title)}</a>` : "<i></i>"}${next ? `<a class="next" href="${BASE}/${next.slug}"><span>${w.next}</span>${esc(next.title)}</a>` : "<i></i>"}</nav>`;
  const toc = doc.toc.filter((t) => t.level <= 3);

  app.innerHTML = `<div class="doc" translate="no">
<nav class="docnav" aria-label="${w.pages}">${nav}</nav>
<article class="docmain">
<header class="dochead"><p class="docgroup">${esc(entry.group)}</p><h1>${esc(entry.title)}</h1>${entry.description ? `<p class="docdesc">${esc(entry.description)}</p>` : ""}
<p class="docacts"><a href="/docs/${lang}/${entry.slug}.md" target="_blank" title="${w.mdTip}">${w.md}</a><a href="${REPO}/${lang}/${entry.file}">${w.edit}</a></p></header>
<div class="md">${doc.html}</div>
${pager}
</article>
<aside class="doctoc">${toc.length ? `<h2>${w.toc}</h2><ul>${toc.map((t) => `<li class="l${t.level}"><a href="#${t.id}">${esc(t.text)}</a></li>`).join("")}</ul>` : ""}</aside>
</div>`;

  // the page row of a narrow screen starts at the page being read
  app.querySelector<HTMLElement>('.docnav a[aria-current]')?.scrollIntoView({ block: "nearest", inline: "center" });
  markReading();
}

/** Marks in the right column the heading being read: the last one above the upper third of the screen. */
function markReading() {
  const links = new Map([...app.querySelectorAll<HTMLAnchorElement>(".doctoc a")].map((a) => [decodeURIComponent(a.hash.slice(1)), a]));
  const heads = [...app.querySelectorAll<HTMLElement>(".md h2, .md h3")].filter((h) => links.has(h.id));
  if (!heads.length || typeof IntersectionObserver === "undefined") return;
  const above = new Set<string>();
  const mark = () => {
    const cur = [...heads].reverse().find((h) => above.has(h.id)) ?? heads[0];
    for (const [id, a] of links) a.toggleAttribute("aria-current", id === cur.id);
  };
  // a heading counts as read once it has passed the top third of the view
  const io = new IntersectionObserver((es) => {
    for (const e of es) {
      if (e.boundingClientRect.top < innerHeight * 0.34) above.add(e.target.id);
      else above.delete(e.target.id);
    }
    mark();
  }, { rootMargin: "0px 0px -66% 0px", threshold: [0, 1] });
  heads.forEach((h) => io.observe(h));
  onCleanup(() => io.disconnect());
  mark();
}
