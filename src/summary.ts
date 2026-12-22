/**
 * The public summary of a term (/app/term?t=) and of an extension (/app/item?id=), written into the app shell by the
 * Worker: what a visitor without an account and a search engine see. The HTML is the same for everyone and holds the
 * call and a few key figures only. The trend, the rivals, the readings and the rest are read by the page itself from
 * /data and /api, so they must never be put in here, not even in a script tag.
 * In the browser the page takes the summary's place once its data is in (web/lib/site.ts, summaryOf).
 */
import type { Brief } from "./brief";
import { APP, INDEX } from "./config";
import type { ItemBrief } from "./items";
import { html, raw, type Raw } from "../lean/html";
import { EXTERNAL_REL } from "../web/lib/links";
import { evidenceOfBrief, reading } from "../web/lib/reading";

export interface Summary {
  title: string;
  description: string;
  /** the one address of this page, from the site's root */
  path: string;
  /** may a search engine list it */
  index: boolean;
  body: string;
}

const num = (n: number) => Math.round(n).toLocaleString("en-US");
const count = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
const LEVEL = ["none", "weak", "fair", "strong"];
/** `id` is the term or the store id: the page checks it before it leaves the summary on screen. */
const wrap = (id: string, body: Raw) => html`<div class="summary" data-of="${id}">${body}</div>`.value;

export const termPath = (term: string) => `${APP}/term?t=${encodeURIComponent(term)}`;
export const itemPath = (id: string) => `${APP}/item?id=${id}`;

/** Is there anything on a term's page for a reader coming from a search engine: extensions carry the term. */
export const termIndexed = (b: Pick<Brief, "matched">) => b.matched > 0;
/** An extension's page is offered to search engines from INDEX.users users on, while the store lists it. */
export const itemIndexed = (x: { users: number | null; gone?: string | null }) => (x.users ?? 0) >= INDEX.users && !x.gone;

export function termSummary(b: Brief, day: string): Summary {
  const r = reading(evidenceOfBrief(b));
  const names = count(b.matched, "extension has the term in its name", "extensions have the term in their name");
  const when = b.entrants ? [`First launch ${count(b.wave_days ?? 0, "day")} ago`, `${num(b.entrants)} in the last 120 days`] : ["No new extension uses this term yet"];
  return {
    title: `${b.term} | Nichedawn`,
    description: `Is it worth building a Chrome extension for "${b.term}"? ${r.call}: ${r.why} ${names}. Scan of ${day}.`,
    path: termPath(b.term),
    index: termIndexed(b),
    body: wrap(b.term, html`<div class="phead"><div><h1 translate="no">${b.term}</h1></div></div>
<p class="sub">From the scan of <a href="${APP}/day/${day}">${day}</a></p>
<div class="card lead term">
<div class="leadhead"><span class="call c-${r.tone}">${r.call}</span><p class="why">${r.why}</p></div>
<dl class="signs">${r.signs.map((s) => html`<div class="sign l${s.level}"><dt>${s.label}</dt><dd><span class="seg3" role="img" aria-label="${LEVEL[s.level]}"><i></i><i></i><i></i></span><b>${s.fact}</b></dd></div>`)}</dl>
<p class="meta small"><span class="facts">${[...when, names].map((f) => html`<span>${f}</span>`)}</span></p>
</div>`),
  };
}

export function itemSummary({ item: x, latest, gone }: ItemBrief): Summary {
  const store = `https://chromewebstore.google.com/detail/x/${x.id}`;
  const rated = x.rating && x.ratings ? { v: x.rating.toFixed(1), n: num(x.ratings) } : null;
  const tile = (v: string, l: string) => html`<div class="tile"><div class="v">${v}</div><div class="l">${l}</div></div>`;
  const row = (name: string, v: string | null, cls = "mono") => v && html`<tr><th>${name}</th><td class="${cls}" translate="no">${v}</td></tr>`;
  const facts = [latest && `${count(latest.users, "user")} on ${latest.day}`, rated && `rated ${rated.v} from ${count(x.ratings!, "rating")}`,
    x.created && `launched on ${x.created}`, x.updated && `last updated on ${x.updated}`].filter(Boolean);
  return {
    title: `${x.name} | Nichedawn`,
    description: `${x.name}, a Chrome extension${facts.length ? `: ${facts.join(", ")}` : ""}.${gone ? ` Missing from the store's list since ${gone}.` : ""}${x.summary ? ` ${x.summary}` : ""}`,
    path: itemPath(x.id),
    index: itemIndexed({ users: latest?.users ?? null, gone }),
    body: wrap(x.id, html`<div class="phead"><div><h1><img class="ico" src="/icon/${x.id}?s=128" width="32" height="32" alt="" referrerpolicy="no-referrer"><span translate="no">${x.name}</span></h1></div>
${gone ? null : html`<div class="right"><a class="btn" href="${store}" target="_blank" rel="${EXTERNAL_REL}">Store page</a></div>`}</div>
<p class="sub"><span class="facts">${[x.summary, x.category].filter(Boolean).map((f) => html`<span translate="no">${f}</span>`)}</span></p>
<div class="tiles">${tile(latest ? num(latest.users) : "–", latest ? `users on ${latest.day}` : "no user count shown")}${tile(rated ? rated.v : "–", rated ? `rating from ${rated.n}` : "no ratings")}</div>
${gone ? html`<p class="meta">Missing from the store's list since ${gone}.</p>` : null}
<h2>Details</h2>
<div class="card"><table class="kv"><tbody>${row("Category", x.category, "")}${row("Launched", x.created)}${row("Last updated", x.updated)}${row("Last read", x.read)}</tbody></table></div>`),
  };
}

const TITLE = "<title>Nichedawn</title>";
const MAIN = /(<main id="app"[^>]*>)[\s\S]*?(<\/main>)/;

/**
 * The app shell with the summary in it: its title, description, one address and body. With null (a term or an
 * extension the scan does not know) the shell as it is, kept out of search engines.
 */
export function withSummary(shell: string, s: Summary | null, origin: string): string {
  const none = `<meta name="robots" content="noindex">`;
  if (!s) return shell.replace(TITLE, () => `${TITLE}\n${none}`);
  const head = html`<title>${s.title}</title>
<meta name="description" content="${s.description}">
<link rel="canonical" href="${origin + s.path}">${s.index ? null : raw(`\n${none}`)}`.value;
  // functions, so a "$" in a name is not read as a pattern
  return shell.replace(TITLE, () => head).replace(MAIN, (_, open: string, close: string) => open + s.body + close);
}

/** Stands for the site's address in the sitemap the build writes; the Worker knows the address, the build does not. */
export const ORIGIN = "{origin}";
/** Most addresses a sitemap may hold (sitemaps.org). */
export const SITEMAP_MAX = 50_000;

/** The sitemap: the landing page, the plain pages (the blog, the terms, the privacy policy), every term with something to show, then the extensions, biggest first. */
export function sitemap(terms: { term: string; day: string }[], ids: string[], plain: { path: string; day?: string }[] = []): string {
  const url = (path: string, day?: string) => html`<url><loc>${ORIGIN + path}</loc>${day && html`<lastmod>${day}</lastmod>`}</url>`.value;
  const all = [url("/"), ...plain.map((b) => url(b.path, b.day)), ...terms.map((t) => url(termPath(t.term), t.day)), ...ids.map((id) => url(itemPath(id)))].slice(0, SITEMAP_MAX);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${all.join("\n")}\n</urlset>\n`;
}
