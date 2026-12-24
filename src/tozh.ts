/**
 * A page's HTML in Chinese, made without a browser: the same phrase table and the same rules as the language switch
 * (web/shell/i18n.ts), for pages that have a Chinese address of their own. The build uses it for the landing page (/zh), the Worker for a
 * keyword's summary. Words the table does not know stay in English; what the scan wrote (translate="no") is left alone.
 */
import { zhHref } from "../web/lib/twins";
import { zh } from "../web/shell/zh";
import { APP } from "./config";
import { onlySelling, onlySponsoring, withSelling, withSponsoring } from "./selling";

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const TOKEN = /<!--[\s\S]*?-->|<!doctype[^>]*>|<(script|style)\b[\s\S]*?<\/\1>|<[^>]+>|[^<]+/gi;
/** As in i18n.ts: a paragraph-sized element may be known as a whole, its words wrap tags. */
const WHOLE_MAX = 1200;
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", copy: "©", nbsp: "\u00a0" };
const plain = (s: string) => s.replace(/&(amp|lt|gt|quot|#39|copy|nbsp);/g, (_, k: string) => NAMED[k]!);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const text = (t: string) => {
  const to = zh(plain(t));
  return to === null ? t : t.replace(/^(\s*)[\s\S]*?(\s*)$/, (_, a: string, b: string) => a + esc(to) + b);
};
const attrs = (tag: string) => tag
  .replace(/ (title|placeholder|aria-label|data-l)="([^"]+)"/g, (all, a: string, v: string) => { const to = zh(plain(v)); return to === null ? all : ` ${a}="${esc(to)}"`; })
  .replace(/^(<a\b[^>]*? href=")([^"]+)"/, (_, a: string, h: string) => `${a}${zhHref(h)}"`);
const kept = (tag: string, name: string) => / translate="no"/.test(tag) || name === "pre" || name === "code" || / class="lbl"/.test(tag);

/** An element's inner HTML as the table writes it (links from the app's root), looked up as a whole. */
function whole(inner: string): string | null {
  // a browser writes quotes and apostrophes in text as they are
  const bare = inner.replace(/(^|>)[^<]+/g, (t) => t.replace(/&quot;/g, '"').replace(/&#39;/g, "'")).replaceAll(`href="${APP}/`, 'href="/'), to = zh(bare);
  return to === null ? null : to.replace(/href="(\/[^"]*)"/g, (_, h: string) => `href="${inner.includes(`href="${APP}${h}"`) ? APP + h : zhHref(h)}"`);
}

export function toZh(page: string): string {
  const toks = page.match(TOKEN) ?? [];
  const name = (t: string) => /^<\/?([\w-]+)/.exec(t)?.[1]!.toLowerCase() ?? "";
  const opens = (t: string) => /^<[a-z]/i.test(t) && !t.endsWith("/>") && !/^<(script|style)\b/i.test(t) && !VOID.has(name(t));
  // where each element ends
  const end = new Map<number, number>(), open: number[] = [];
  toks.forEach((t, i) => {
    if (opens(t)) open.push(i);
    else if (t.startsWith("</")) {
      // an element left open inside this one (a <p> or <li> without its end) is not taken as a whole
      let at = open.length - 1;
      while (at >= 0 && name(toks[open[at]!]!) !== name(t)) at--;
      if (at >= 0) { end.set(open[at]!, i); open.length = at; }
    }
  });
  let out = "";
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i]!;
    if (!t.startsWith("<")) { out += text(t); continue; }
    // links that wait for the Worker (selling.ts)
    if (t.startsWith("<!--selling ")) { out += onlySelling(toZh(withSelling(t, true))); continue; }
    if (t.startsWith("<!--sponsoring ")) { out += onlySponsoring(toZh(withSponsoring(t, true))); continue; }
    if (!opens(t)) { out += VOID.has(name(t)) ? attrs(t) : t; continue; }
    const to = end.get(i), n = name(t);
    if (to !== undefined && kept(t, n)) { out += toks.slice(i, to + 1).join(""); i = to; continue; }
    out += attrs(t);
    if (to === undefined || to - i < 3) continue;
    const inner = toks.slice(i + 1, to).join(""), known = inner.length <= WHOLE_MAX ? whole(inner) : null;
    if (known !== null) { out += known + toks[to]; i = to; }
  }
  return out;
}
