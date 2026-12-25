/**
 * Which store page a tab shows. Only the address is read, never the page: a store search is
 * https://chromewebstore.google.com/search/<words>, an extension .../detail/<name>/<id> (the old chrome.google.com/webstore/search/<words>
 * redirects there). The words become a term the way the site cleans one (src/live.ts cleanTerm).
 */
import { toks } from "../../src/check";
import { CHECK } from "../../src/config";
import { idIn } from "../../src/storeid";

export type Place =
  | { kind: "search"; term: string; typed: string }
  /** a store search whose words have no letters or digits the scan reads (another script, punctuation) */
  | { kind: "search-unreadable"; typed: string }
  /** the store page of one extension, or its reviews */
  | { kind: "item"; id: string }
  | { kind: "other" };

/** The term the site would check for these words, or null when there is none (under two characters). */
export function cleanWords(raw: string): string | null {
  const words = toks(raw).slice(0, CHECK.maxWords);
  let term = words.join(" ");
  if (term.length > CHECK.maxChars) term = term.slice(0, CHECK.maxChars).replace(/\s+\S*$/, "");
  return term.length >= 2 ? term : null;
}

export function placeOf(address: string | undefined | null): Place {
  let u: URL;
  try {
    u = new URL(address ?? "");
  } catch {
    return { kind: "other" };
  }
  if (u.protocol !== "https:") return { kind: "other" };
  const id = idIn(u.origin + u.pathname);
  if (id) return { kind: "item", id };
  const m = u.hostname === "chromewebstore.google.com" ? u.pathname.match(/^\/search\/([^/]+)/)
    : u.hostname === "chrome.google.com" ? u.pathname.match(/^\/webstore\/search\/([^/]+)/) : null;
  if (!m) return { kind: "other" };
  let typed: string;
  try {
    typed = decodeURIComponent(m[1].replace(/\+/g, " ")).trim();
  } catch {
    return { kind: "other" };
  }
  if (!typed) return { kind: "other" };
  const term = cleanWords(typed);
  return term ? { kind: "search", term, typed } : { kind: "search-unreadable", typed };
}
