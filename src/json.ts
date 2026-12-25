/**
 * Reads a JSON file as a person wrote it: the pieces to colour, where each value stands, and the first mistake with its place, which
 * JSON.parse does not say the same way in every browser. Comments are read, as Chrome reads them in a manifest. No DOM.
 */
export type Kind = "key" | "string" | "number" | "word" | "mark" | "comment" | "bad";
export interface Range { from: number; to: number }
export interface Token extends Range { kind: Kind }
/** A value: its keys and places from the top, where it stands, and where its key does. text: of a string. */
export interface Spot extends Range { path: string[]; key: Range | null; text: string | null; box: boolean }
export type Why = "empty" | "object" | "comma" | "lastComma" | "colon" | "key" | "quotes" | "string" | "value" | "open" | "close" | "after";
export interface Fault extends Range { why: Why }
export interface JsonText { tokens: Token[]; spots: Spot[]; fault: Fault | null }

const PIECE = /[\s\uFEFF]+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"?|[{}[\],:]|-?\d[\w.+-]*|[A-Za-z_$][\w$-]*|'[^'\n]*'?|[^\s]/g;
const NUMBER = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/;

function kindOf(s: string): Kind {
  const c = s[0]!;
  if (c === '"') return "string";
  if ("{}[],:".includes(c)) return "mark";
  if (s.startsWith("//") || s.startsWith("/*")) return "comment";
  if (NUMBER.test(s)) return "number";
  return s === "true" || s === "false" || s === "null" ? "word" : "bad";
}
const unquote = (s: string): string | null => { try { return JSON.parse(s) as string; } catch { return null; } };

export function readJson(text: string): JsonText {
  const tokens: Token[] = [], spots: Spot[] = [];
  for (const m of text.matchAll(PIECE)) if (!/^[\s\uFEFF]/.test(m[0])) tokens.push({ kind: kindOf(m[0]), from: m.index, to: m.index + m[0].length });
  let fault: Fault | null = null;
  const fail = (why: Why, at: Range) => { fault ??= { why, from: at.from, to: at.to }; };

  // what may come next, inside which brackets
  const open: { list: boolean; at: Token; n: number; path: string[]; spot: Spot }[] = [];
  let next: "value" | "key" | "colon" | "comma" | "end" = "value", first = true, key: Token | null = null, name = "", last: Token | null = null;
  for (const t of tokens) {
    if (t.kind === "comment") continue;
    const s = text.slice(t.from, t.to), box = open.at(-1);
    if (next === "end") { fail("after", t); break; }
    if (t.kind === "bad") { fail(s[0] === "'" || (next === "key" && /^[\w$]/.test(s)) ? "quotes" : next === "comma" ? "comma" : "value", next === "comma" ? last! : t); break; }
    if (t.kind === "string" && unquote(s) === null) { fail("string", t); break; }
    if (s === "}" || s === "]") {
      if (!box || box.list !== (s === "]")) { fail("close", t); break; }
      if (!(next === "comma" || (first && next !== "colon"))) { fail(last && text[last.from] === "," ? "lastComma" : "value", last ?? t); break; }
      box.spot.to = t.to;
      open.pop();
      next = open.length ? "comma" : "end"; first = false; last = t;
      continue;
    }
    if (next === "comma") {
      if (s !== ",") { fail("comma", last!); break; }
      box!.n++; next = box!.list ? "value" : "key"; first = false;
    } else if (next === "colon") {
      if (s !== ":") { fail("colon", key!); break; }
      next = "value"; first = false;
    } else if (next === "key") {
      if (t.kind !== "string") { fail(s === "," ? "value" : "key", t); break; }
      t.kind = "key"; key = t; name = unquote(s)!; next = "colon";
    } else {
      if (s === "," || s === ":") { fail("value", t); break; }
      const deep = s === "{" || s === "[", path = !box ? [] : [...box.path, box.list ? String(box.n) : name];
      if (!box && s !== "{") { fail("object", t); break; }
      const spot: Spot = { from: t.from, to: t.to, path, key: box && !box.list ? { from: key!.from, to: key!.to } : null, text: t.kind === "string" ? unquote(s) : null, box: deep };
      spots.push(spot);
      if (deep) { open.push({ list: s === "[", at: t, n: 0, path, spot }); next = s === "[" ? "value" : "key"; first = true; }
      else { next = "comma"; first = false; }
    }
    last = t;
  }
  if (!fault && next !== "end") {
    if (!last) fail("empty", { from: 0, to: 0 });
    else fail("open", open.at(-1)?.at ?? last);
  }
  return { tokens, spots, fault };
}

/** The line a place is on, from 1. */
export function lineOf(text: string, at: number): number {
  let n = 1;
  for (let i = text.indexOf("\n"); i >= 0 && i < at; i = text.indexOf("\n", i + 1)) n++;
  return n;
}

/** What is wrong, in the words of the page. */
export const faultSays: Record<Why, string> = {
  empty: "The file is empty",
  object: "The file has to start with {",
  comma: "A comma is missing after this",
  lastComma: "Take out the comma before the closing bracket",
  colon: "A colon is missing after this name",
  key: "A name in double quotes belongs here",
  quotes: "This needs double quotes",
  string: "This text is not closed, or has a character JSON does not take",
  value: "A value is missing or not valid here",
  open: "This bracket is never closed",
  close: "This bracket closes nothing",
  after: "Something is left over after the end",
};

/** The text without its comments, everything else in its place. */
export const withoutComments = (text: string, tokens: Token[]) =>
  tokens.reduceRight((s, t) => (t.kind === "comment" ? s.slice(0, t.from) + s.slice(t.from, t.to).replace(/[^\n]/g, " ") + s.slice(t.to) : s), text.replace(/^\uFEFF/, " "));

const WIDTH = 80;
/** Two spaces a level, one key a line, and a list of plain values on one line where it fits. The order of the keys and the comments stay. For a text without a fault. */
export function formatJson(text: string, tokens = readJson(text).tokens): string {
  const at = (i: number) => (tokens[i] ? text.slice(tokens[i].from, tokens[i].to) : "");
  let out = "", depth = 0, fresh = false;
  const put = (s: string) => { if (fresh && out) out += `\n${"  ".repeat(depth)}`; fresh = false; out += s; };
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!, s = at(i);
    if (t.kind === "comment") {
      const beside = i > 0 && !text.slice(tokens[i - 1]!.to, t.from).includes("\n");
      if (beside) { fresh = false; put(` ${s.trimEnd()}`); } else { fresh = true; put(s.trimEnd()); }
      fresh = true;
    } else if (s === "{" || s === "[") {
      if (at(i + 1) === (s === "{" ? "}" : "]")) { put(s + at(++i)); continue; }
      let end = i + 1;
      if (s === "[") while (tokens[end] && (at(end) === "," || !["mark", "comment"].includes(tokens[end]!.kind))) end++;
      const line = s === "[" && at(end) === "]" ? `[${tokens.slice(i + 1, end).map((x, k) => (at(i + 1 + k) === "," ? ", " : text.slice(x.from, x.to))).join("")}]` : null;
      if (line && out.length - (out.lastIndexOf("\n") + 1) + line.length < WIDTH) { put(line); i = end; continue; }
      put(s); depth++; fresh = true;
    } else if (s === "}" || s === "]") { depth--; fresh = true; put(s); }
    else if (s === ",") { put(s); fresh = true; }
    else put(s === ":" ? ": " : s);
  }
  return `${out}\n`;
}

/** A piece of a line as it is drawn. mark: what a finding or a mistake says about it. */
export interface Bit { s: string; kind: Kind | null; mark: string | null }
export interface Mark extends Range { cls: string }
/** Past this many characters a file is drawn in one colour, so that typing stays quick. */
const PLAIN = 100_000;
/** The lines of a text as coloured pieces. Nothing is lost: the pieces of all lines, with their line ends, are the text. */
export function bitsOf(text: string, tokens: Token[], marks: Mark[]): Bit[][] {
  const rows: Bit[][] = [[]];
  // where a mark starts or ends a piece does too
  const put = (from: number, to: number, kind: Kind | null) => {
    if (from >= to) return;
    const cuts = [...new Set([from, to, ...marks.flatMap((m) => [m.from, m.to]).filter((x) => x > from && x < to)])].sort((a, b) => a - b);
    for (let i = 1; i < cuts.length; i++) {
      const mark = marks.find((m) => m.from < cuts[i]! && m.to > cuts[i - 1]!)?.cls ?? null;
      text.slice(cuts[i - 1], cuts[i]).split("\n").forEach((s, k) => { if (k) rows.push([]); if (s) rows.at(-1)!.push({ s, kind, mark }); });
    }
  };
  let at = 0;
  if (text.length <= PLAIN) for (const t of tokens) { put(at, t.from, null); put(t.from, t.to, t.kind); at = t.to; }
  put(at, text.length, null);
  return rows;
}
