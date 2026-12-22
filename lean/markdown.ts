/**
 * Markdown into HTML, small and with no dependencies: enough for a site's docs, written by the people who run
 * the site. Runs in the browser and at build time alike (no DOM).
 *
 *   const doc = markdown(text)   { meta, title, html, toc }
 *
 * What it reads (the common part of CommonMark and GitHub's flavour):
 *   front matter        --- / key: value / --- at the very top (doc.meta)
 *   # to ######         headings; each gets an id from its words (CJK kept), or {#own-id} at its end
 *   paragraphs, ---     a blank line between blocks; *** or --- alone is a rule
 *   - * + and 1.        lists, nested by indenting two or more spaces; "- [ ]" / "- [x]" are ticks
 *   > quote             and GitHub's alerts: > [!NOTE], [!TIP], [!IMPORTANT], [!WARNING], [!CAUTION]
 *   ``` lang            fenced code (escaped, class="language-lang")
 *   | a | b |           tables with a |---|:--:| line under the head, aligned as it says
 *   inline              **bold**, *em* or _em_, ~~gone~~, `code`, [text](href "title"), ![alt](src),
 *                       <https://…>, \* escapes, a line ending in two spaces or \ breaks
 *   <kbd> <br> <sup> <sub> <mark>   the only HTML kept; every other < is shown as text
 *
 * Everything else is escaped: a document cannot put a script or an attribute on the page. Links keep only
 * http(s), mailto, site paths (/x), #anchors and relative paths.
 */

/** One page of a docs folder, as lean/docs.ts lists it in index.json. */
export interface DocEntry { slug: string; title: string; group: string; description: string; file: string }
export interface TocEntry { level: number; id: string; text: string }
export interface MdDoc {
  /** The front matter, as strings. */
  meta: Record<string, string>;
  /** meta.title, else the first # heading, else "". */
  title: string;
  html: string;
  /** Every ## to #### heading, in order: what an "On this page" list needs. */
  toc: TocEntry[];
}
export interface MdOptions {
  /** Drop the first # heading from html (the page draws the title itself). Default false. */
  dropTitle?: boolean;
  /** Rewrite a link's href (e.g. "./verdict.md" into "/method/verdict"). Return the href to keep it. */
  link?: (href: string) => string;
}

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);

/** Front matter split from the body. Values are trimmed; quotes around a value are taken off. */
export function frontMatter(src: string): { meta: Record<string, string>; body: string } {
  const m = src.replace(/^\uFEFF/, "").match(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
  if (!m) return { meta: {}, body: src.replace(/^\uFEFF/, "") };
  const meta: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([\w-]+)\s*:\s*(.*)$/);
    if (kv) meta[kv[1]] = kv[2].trim().replace(/^(["'])(.*)\1$/, "$2");
  }
  return { meta, body: src.slice(m[0].length) };
}

/** An id from a heading's words: lower case, spaces to -, other marks dropped; letters of any script kept. */
export function slugify(text: string): string {
  return text.toLowerCase().replace(/<[^>]+>/g, "").replace(/&[a-z#0-9]+;/g, "")
    .replace(/[^\p{L}\p{N}\s_-]/gu, "").trim().replace(/\s+/g, "-") || "section";
}

const SAFE_HREF = /^(https?:|mailto:|\/|#|\.{0,2}\/|[\w.-]+(?:[/#?]|$))/i;
const ALERTS: Record<string, string> = { NOTE: "Note", TIP: "Tip", IMPORTANT: "Important", WARNING: "Warning", CAUTION: "Caution" };
const KEPT_TAGS = /&lt;(\/?)(kbd|br|sup|sub|mark)\s*\/?&gt;/g;

/** One line of inline Markdown into HTML. Exported for a heading or a label drawn elsewhere. */
export function inline(src: string, opts: MdOptions = {}): string {
  const held: string[] = [];
  const hold = (h: string) => `\u0000${held.push(h) - 1}\u0000`;
  let s = src
    // \* and friends: the character as it is
    .replace(/\\([\\`*_{}[\]()#+\-.!|~<>])/g, (_, c: string) => hold(esc(c)))
    // `code` (and ``code with ` inside``)
    .replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (_, _t, c: string) => hold(`<code>${esc(c.replace(/^ (.*) $/, "$1"))}</code>`))
    // <https://…> autolinks
    .replace(/<(https?:\/\/[^\s>]+)>/g, (_, u: string) => hold(`<a href="${esc(u)}">${esc(u)}</a>`));
  const href = (raw: string) => {
    const h = opts.link ? opts.link(raw) : raw;
    return SAFE_HREF.test(h) ? esc(h) : "#";
  };
  s = esc(s)
    // ![alt](src "title")
    .replace(/!\[([^\]]*)\]\(\s*([^\s)]+)(?:\s+&quot;(.*?)&quot;)?\s*\)/g, (_, alt: string, src: string, t?: string) =>
      hold(`<img src="${href(unescape(src))}" alt="${alt}"${t ? ` title="${t}"` : ""} loading="lazy">`))
    // [text](href "title")
    .replace(/\[((?:[^\][]|\[[^\]]*\])+)\]\(\s*([^\s)]+)(?:\s+&quot;(.*?)&quot;)?\s*\)/g, (_, text: string, h: string, t?: string) =>
      `<a href="${href(unescape(h))}"${t ? ` title="${t}"` : ""}>${text}</a>`)
    .replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, "<strong>$2</strong>")
    .replace(/\*(?=[^\s*])([\s\S]*?[^\s*])\*/g, "<em>$1</em>")
    .replace(/(^|[^\p{L}\p{N}_])_(?=\S)([\s\S]*?\S)_(?![\p{L}\p{N}_])/gu, "$1<em>$2</em>")
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, "<del>$1</del>")
    .replace(KEPT_TAGS, "<$1$2>")
    // a hard break: two spaces or a backslash at the end of a line
    .replace(/(?: {2,}|\\)\n/g, "<br>\n");
  // held parts may hold others (a code span inside a link's text): undo until none is left
  while (s.includes("\u0000")) s = s.replace(/\u0000(\d+)\u0000/g, (_, i: string) => held[+i]);
  return s;
}
/** The text of an href as written, from its escaped form. */
const unescape = (s: string) => s.replace(/&(amp|lt|gt|quot|#39);/g, (m) => ({ "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" })[m]!);

type Ctx = { opts: MdOptions; toc: TocEntry[]; ids: Map<string, number>; title: string | null; dropped: boolean };

const isBlank = (l: string) => !l.trim();
const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([\w+#.-]*)?.*$/;
const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const BULLET = /^( {0,3})([-*+]|\d{1,9}[.)])([ \t]+|$)/;
const QUOTE = /^ {0,3}> ?/;
const TABLE_SEP = /^ {0,3}\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

const cells = (line: string) => {
  // a | inside `code` or written \| is not a column edge
  const out: string[] = [];
  let cur = "", code = false;
  const s = line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\" && s[i + 1] === "|") { cur += "|"; i++; continue; }
    if (c === "`") code = !code;
    if (c === "|" && !code) { out.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  out.push(cur.trim());
  return out;
};

function blocks(lines: string[], ctx: Ctx): string {
  const out: string[] = [];
  let i = 0;
  const startsBlock = (l: string, next?: string) =>
    FENCE.test(l) || HEADING.test(l) || RULE.test(l) || QUOTE.test(l) || BULLET.test(l) ||
    (l.includes("|") && next !== undefined && TABLE_SEP.test(next) && next.includes("-"));

  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) { i++; continue; }

    // ``` fenced code
    const fence = line.match(FENCE);
    if (fence) {
      const mark = fence[1], code: string[] = [];
      for (i++; i < lines.length && !lines[i].trimStart().startsWith(mark); i++) code.push(lines[i]);
      i++;
      const lang = fence[2] ? ` class="language-${esc(fence[2])}"` : "";
      out.push(`<pre><code${lang}>${esc(code.join("\n"))}</code></pre>`);
      continue;
    }

    // # heading {#id}
    const h = line.match(HEADING);
    if (h) {
      i++;
      const level = h[1].length;
      let text = h[2] ?? "", id = "";
      const own = text.match(/\s*\{#([\w-]+)\}$/);
      if (own) { id = own[1]; text = text.slice(0, own.index); }
      const body = inline(text, ctx.opts);
      if (level === 1 && ctx.title === null) {
        ctx.title = body.replace(/<[^>]+>/g, "");
        if (ctx.opts.dropTitle) { ctx.dropped = true; continue; }
      }
      id ||= slugify(body);
      const n = ctx.ids.get(id) ?? 0;
      ctx.ids.set(id, n + 1);
      if (n) id += `-${n}`;
      if (level >= 2 && level <= 4) ctx.toc.push({ level, id, text: body.replace(/<[^>]+>/g, "") });
      out.push(`<h${level} id="${id}">${body}</h${level}>`);
      continue;
    }

    if (RULE.test(line)) { out.push("<hr>"); i++; continue; }

    // > quote, and > [!NOTE] alerts
    if (QUOTE.test(line)) {
      const inner: string[] = [];
      for (; i < lines.length && !isBlank(lines[i]); i++) inner.push(lines[i].replace(QUOTE, ""));
      const alert = inner[0]?.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i);
      if (alert) {
        const kind = alert[1].toUpperCase();
        out.push(`<div class="md-alert md-${kind.toLowerCase()}" role="note"><p class="md-alert-title">${ALERTS[kind]}</p>${blocks(inner.slice(1), ctx)}</div>`);
      } else out.push(`<blockquote>${blocks(inner, ctx)}</blockquote>`);
      continue;
    }

    // | table |
    if (line.includes("|") && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]) && lines[i + 1].includes("-")) {
      const head = cells(line);
      const align = cells(lines[i + 1]).map((c) => (c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : c.startsWith(":") ? "left" : ""));
      const td = (tag: string, c: string, k: number) => `<${tag}${align[k] ? ` style="text-align:${align[k]}"` : ""}>${inline(c, ctx.opts)}</${tag}>`;
      const rows: string[] = [];
      for (i += 2; i < lines.length && !isBlank(lines[i]) && lines[i].includes("|"); i++) {
        const r = cells(lines[i]);
        rows.push(`<tr>${head.map((_, k) => td("td", r[k] ?? "", k)).join("")}</tr>`);
      }
      out.push(`<div class="md-table"><table><thead><tr>${head.map((c, k) => td("th", c, k)).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`);
      continue;
    }

    // - list / 1. list
    const b = line.match(BULLET);
    if (b) {
      const ordered = /\d/.test(b[2]);
      const start = ordered ? parseInt(b[2], 10) : 1;
      const items: string[][] = [];
      let loose = false;
      while (i < lines.length) {
        const m = lines[i].match(BULLET);
        if (!m || /\d/.test(m[2]) !== ordered) break;
        const indent = m[0].length;
        const item = [lines[i].slice(m[0].length)];
        for (i++; i < lines.length; i++) {
          const l = lines[i];
          if (isBlank(l)) {
            // a blank line inside an item continues it only when the next line is indented under it
            if (/^\s{2,}\S/.test(lines[i + 1] ?? "")) { item.push(""); continue; }
            break;
          }
          const lead = l.match(/^\s*/)![0].length;
          if (lead >= 2) item.push(l.slice(Math.min(lead, indent)));
          else if (BULLET.test(l) || startsBlock(l, lines[i + 1])) break;
          else item.push(l); // a lazy continuation of the item's paragraph
        }
        items.push(item);
        if (isBlank(lines[i] ?? "") && BULLET.test(lines[i + 1] ?? "") && /\d/.test(lines[i + 1].match(BULLET)![2]) === ordered) { loose = true; i++; }
      }
      const lis = items.map((item) => {
        let first = item[0], tick = "";
        const t = first.match(/^\[([ xX])\][ \t]+/);
        if (t) { tick = `<input type="checkbox" disabled${t[1] === " " ? "" : " checked"}> `; first = first.slice(t[0].length); }
        let body = blocks([first, ...item.slice(1)], ctx);
        // a tight list keeps its items' text out of <p>
        if (!loose) body = body.replace(/^<p>([\s\S]*?)<\/p>/, "$1");
        return `<li${tick ? ' class="md-task"' : ""}>${tick}${body}</li>`;
      });
      const tag = ordered ? "ol" : "ul";
      out.push(`<${tag}${ordered && start !== 1 ? ` start="${start}"` : ""}>${lis.join("")}</${tag}>`);
      continue;
    }

    // a paragraph: lines up to a blank one or the start of another block
    const para = [line.trim()];
    for (i++; i < lines.length && !isBlank(lines[i]) && !startsBlock(lines[i], lines[i + 1]); i++) para.push(lines[i].replace(/^\s+/, ""));
    // a hard break needs the trailing spaces or backslash, so only the start of each line is trimmed
    out.push(`<p>${inline(para.join("\n").replace(/[ \t]+$/, ""), ctx.opts)}</p>`);
  }
  return out.join("\n");
}

/** A Markdown document into HTML, with its front matter, title and headings. */
export function markdown(src: string, opts: MdOptions = {}): MdDoc {
  const { meta, body } = frontMatter(src);
  const ctx: Ctx = { opts, toc: [], ids: new Map(), title: null, dropped: false };
  const html = blocks(body.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n"), ctx);
  return { meta, title: meta.title ?? ctx.title ?? "", html, toc: ctx.toc };
}

/** What a file name starts with to put it in order, not part of its address: a number ("01-") or a day ("2026-12-22-"). */
export const ORDER = /^(\d{4}-\d{2}-\d{2}|\d+)[-_]/;

/**
 * A link written in a page as another page's file ("02-terms.md#x", "./terms.md") into the
 * page's address under base ("/method/terms#x"). Other links are kept as they are.
 */
export function docHref(href: string, base: string): string {
  const m = href.match(/^(?:\.\/)?([\w-]+)\.md(#.*)?$/);
  return m ? `${base}/${m[1].replace(ORDER, "")}${m[2] ?? ""}` : href;
}
