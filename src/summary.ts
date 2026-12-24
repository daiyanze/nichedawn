/**
 * The public summary of a term (/app/term?t=) and of an extension (/app/item?id=), written into the app shell by the
 * Worker: what a visitor without an account and a search engine see. The HTML is the same for everyone and holds the
 * call and a few key figures only. The trend, the rivals, the readings and the rest are read by the page itself from
 * /data and /api, so they must never be put in here, not even in a script tag.
 * In the browser the page takes the summary's place once its data is in (web/lib/site.ts, summaryOf).
 */
import type { Brief } from "./brief";
import { APP, INDEX, JUDGE as J, SCAN } from "./config";
import type { ItemBrief } from "./items";
import { html, raw, type Raw } from "../lean/html";
import { EXTERNAL_REL } from "../web/lib/links";
import { evidenceOfBrief, reading, type Evidence, type Reading } from "../web/lib/reading";
import { zh } from "../web/shell/zh";
import { onlySelling } from "./selling";
import { shareHead } from "./share";
import { toZh } from "./tozh";

export interface Summary {
  title: string;
  description: string;
  /** the one address of this page, from the site's root */
  path: string;
  /** may a search engine list it */
  index: boolean;
  body: string;
  /** the same page in the other language; none: the page is in English only */
  alternates?: { en: string; zh: string };
  zh?: boolean;
}

const num = (n: number) => Math.round(n).toLocaleString("en-US");
const count = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
const LEVEL = ["none", "weak", "fair", "strong"];
/** `id` is the term or the store id: the page checks it before it leaves the summary on screen. */
const wrap = (id: string, body: Raw) => html`<div class="summary" data-of="${id}">${body}</div>`.value;

export const termPath = (term: string, lang: "en" | "zh" = "en") => `${APP}/term?t=${encodeURIComponent(term)}${lang === "zh" ? "&lang=zh" : ""}`;
export const itemPath = (id: string) => `${APP}/item?id=${id}`;

/** Is there anything on a term's page for a reader coming from a search engine: extensions carry the term. */
export const termIndexed = (b: Pick<Brief, "matched">) => b.matched > 0;
/** Is an extension big enough for the sitemap. */
export const itemListed = (x: { users: number | null; gone?: string | null }) => itemIndexed(x) && (x.users ?? 0) >= INDEX.listed;
/** An extension's page is offered to search engines from INDEX.users users on, while the store lists it. */
export const itemIndexed = (x: { users: number | null; gone?: string | null }) => (x.users ?? 0) >= INDEX.users && !x.gone;

/** What a call stands for, in one sentence. */
const MEANS: Record<Reading["call"], string> = {
  "Build now": `Build now means new extensions from at least ${J.growPublishers} publishers are growing, the first one is at most ${J.lateDays} days old and none has ${num(J.takenUsers)} users.`,
  Watch: "Watch means at least one new extension is growing, but something still speaks against starting.",
  Skip: "Skip means no new extension is growing, or one of the limits of the rules applies.",
};

/** The questions a person has who searched for the keyword, answered from the figures above and nothing else. Every sentence has its Chinese in zh.ts. */
function answers(b: Brief, day: string, e: Evidence, r: Reading): Raw | null {
  if (!b.matched) return null;
  const say = (...s: (string | false)[]) => html`<p>${s.filter(Boolean).map((t, i) => html`${i ? " " : ""}<span>${t}</span>`)}</p>`, left = e.left ?? 0;
  return html`<section class="faq md">
<h2>${`Is "${b.term}" worth building a Chrome extension for?`}</h2>
${say(`The call is ${r.call}.`, r.why, MEANS[r.call])}
<h2>${`How much competition does "${b.term}" have?`}</h2>
${say(b.matched === 1 ? `1 extension in the Chrome Web Store has "${b.term}" in its name or summary.` : `${num(b.matched)}${b.matched >= SCAN.matchCap ? " or more" : ""} extensions in the Chrome Web Store have "${b.term}" in their name or summary.`,
    b.entrants > 0 && `${num(b.entrants)} of them launched in the last 120 days.`, `The biggest has ${count(e.leaderUsers, "user")}.`,
    e.big > 0 ? `${count(e.big, "extension already has", "extensions already have")} 10,000 users or more.` : "None has reached 10,000 users.")}
<h2>${`Is it too late to start on "${b.term}"?`}</h2>
${!b.entrants ? say("No extension with it launched in the last 120 days, so there is no wave to be early for.")
    : left > 0 ? say(`Not by the scan's rules: the first new extension launched ${count(b.wave_days ?? 0, "day")} ago, and ${count(left, "day")} are left before the term is too old for Build now.`)
    : say(`By the scan's rules, yes: the first new extension launched ${count(b.wave_days ?? 0, "day")} ago.`, `Over the past year, extensions that came more than ${J.lateDays} days after the first one did about half as well as earlier ones.`)}
<h2>Where do these numbers come from?</h2>
${say(`From names, user counts and launch dates on public Chrome Web Store pages, in the scan of ${day}.`, "The store rounds user counts, so small changes do not show.")}
<p class="facts"><a href="/manual/verdict">How a call is made</a><a href="/record">Track record</a><a href="/report">Reports</a></p>
</section>`;
}

/** The summary of a term, in English or in Chinese (&lang=zh). */
export function termSummary(b: Brief, day: string, lang: "en" | "zh" = "en"): Summary {
  const e = evidenceOfBrief(b), r = reading(e);
  const names = count(b.matched, "extension has the term in its name", "extensions have the term in their name");
  const when = b.entrants ? [`First launch ${count(b.wave_days ?? 0, "day")} ago`, `${num(b.entrants)} in the last 120 days`] : ["No new extension uses this term yet"];
  const title = `${b.term}: Chrome extension keyword, demand and competition | Nichedawn`, cn = (s: string) => zh(s) ?? s;
  const body = wrap(b.term, html`<div class="phead"><div><h1 translate="no">${b.term}</h1></div></div>
<p class="sub">From the scan of <a href="${APP}/day/${day}">${day}</a></p>
<div class="card lead term">
<div class="leadhead"><span class="call c-${r.tone}">${r.call}</span><p class="why">${r.why}</p></div>
<dl class="signs">${r.signs.map((s) => html`<div class="sign l${s.level}"><dt>${s.label}</dt><dd><span class="seg3" role="img" aria-label="${LEVEL[s.level]}"><i></i><i></i><i></i></span><b>${s.fact}</b></dd></div>`)}</dl>
<p class="meta small"><span class="facts">${[...when, names].map((f) => html`<span>${f}</span>`)}</span></p>
</div>
${answers(b, day, e, r)}`);
  return {
    title: lang === "zh" ? cn(title) : title,
    description: lang === "zh" ? `“${b.term}”值得做成 Chrome 插件吗？${cn(r.call)}：${cn(r.why)}${cn(names)}。${day} 的扫描。`
      : `Is it worth building a Chrome extension for "${b.term}"? ${r.call}: ${r.why} ${names}. Scan of ${day}.`,
    path: termPath(b.term, lang), index: termIndexed(b), // Chinese puts no space between sentences
    body: lang === "zh" ? toZh(body).replaceAll("</span> <span>", "</span><span>") : body,
    alternates: { en: termPath(b.term), zh: termPath(b.term, "zh") }, zh: lang === "zh",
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
${shareHead(s.zh ? "zh" : "en", origin)}<link rel="canonical" href="${origin + s.path}">${s.alternates && html`
<link rel="alternate" hreflang="en" href="${origin + s.alternates.en}">
<link rel="alternate" hreflang="zh-CN" href="${origin + s.alternates.zh}">
<link rel="alternate" hreflang="x-default" href="${origin + s.alternates.en}">`}${s.index ? null : raw(`\n${none}`)}`.value;
  // functions, so a "$" in a name is not read as a pattern
  // a Chinese page says so itself (data-lang), whatever language the reader last chose (web/shell/i18n.ts)
  const page = s.zh ? toZh(shell.replace(MAIN, "$1$2")).replace('<html lang="en">', '<html lang="zh-CN" class="i18n" data-lang="zh">') : shell;
  return page.replace(TITLE, () => head).replace(MAIN, (_, open: string, close: string) => open + s.body + close);
}

/** Stands for the site's address in the sitemap the build writes; the Worker knows the address, the build does not. */
export const ORIGIN = "{origin}";
/** Most addresses a sitemap may hold (sitemaps.org). */
export const SITEMAP_MAX = 50_000;

/** The sitemap: the landing page, the plain pages (the blog, the terms, the privacy policy), every term with something to show (in English and in Chinese), then the extensions, biggest first. */
/** Listed only while Pro is sold. */
const PRICES = ["/pricing", "/pricing/zh"];
export function sitemap(terms: { term: string; day: string }[], ids: string[], plain: { path: string; day?: string }[] = []): string {
  const url = (path: string, day?: string) => html`<url><loc>${ORIGIN + path}</loc>${day && html`<lastmod>${day}</lastmod>`}</url>`.value;
  const all = [url("/"), url("/zh"), ...PRICES.map((p) => onlySelling(url(p))), ...plain.map((b) => url(b.path, b.day)), ...(["en", "zh"] as const).flatMap((l) => terms.map((t) => url(termPath(t.term, l), t.day))), ...ids.map((id) => url(itemPath(id)))].slice(0, SITEMAP_MAX);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${all.join("\n")}\n</urlset>\n`;
}
