/** Parsing Chrome Web Store pages: the data sits in AF_initDataCallback JSON blobs, not in the markup. */
import { REMOVED } from "./config";
import type { Item } from "./types";

const BLOB = /AF_initDataCallback\(\{key: '(ds:\d+)'[\s\S]*?data:([\s\S]*?), sideChannel: \{\}\}\);/g;
const ID = /^[a-p]{32}$/;
/** Store icons are served from lh3.googleusercontent.com; anything else in that field is not kept. */
export const ICON = /^https:\/\/lh3\.googleusercontent\.com\/[\w-]+$/;

export function blobs(html: string): unknown[] {
  const out: unknown[] = [];
  for (const m of html.matchAll(BLOB)) {
    try {
      out.push(JSON.parse(m[2]));
    } catch {
      /* not JSON: skip */
    }
  }
  return out;
}

const isRecord = (o: unknown): boolean =>
  Array.isArray(o) && o.length > 15 && typeof o[0] === "string" && ID.test(o[0]) && typeof o[2] === "string";

function walk(o: unknown, acc: Map<string, Item>): void {
  if (!Array.isArray(o)) return;
  if (isRecord(o)) {
    const c11 = o.length > 11 && Array.isArray(o[11]) && o[11].length ? o[11][0] : null;
    const c17 = o.length > 17 && Array.isArray(o[17]) && o[17].length ? o[17][0] : null;
    acc.set(o[0], {
      id: o[0],
      name: o[2],
      rating: o[3] ?? null,
      nr: o[4] ?? null,
      desc: o[6] ?? null,
      site: o[7] ?? null,
      cat: typeof c11 === "string" ? c11 : null,
      users: typeof o[14] === "number" ? o[14] : null,
      created: typeof c17 === "number" ? c17 : null,
      icon: typeof o[1] === "string" && ICON.test(o[1]) ? o[1] : null,
    });
    return;
  }
  for (const x of o) walk(x, acc);
  // a detail page wraps its own record: [record, …, version (13), [updated seconds, nanos] (14), …]
  if (isRecord(o[0]) && Array.isArray(o[14]) && typeof o[14][0] === "number") {
    const own = acc.get(o[0][0] as string);
    if (own) own.updated = o[14][0];
    // the publisher block also holds an e-mail and a postal address: neither is kept, nor a display name that is an e-mail
    const p = o[10];
    if (own && Array.isArray(p) && typeof p[10] === "string") own.pub = { id: p[10], name: typeof p[5] === "string" && !p[5].includes("@") ? p[5] : null };
  }
}

/** Every extension record found in a page, by id (without the ones in config.REMOVED). */
export function parseItems(html: string): Map<string, Item> {
  const acc = new Map<string, Item>();
  for (const b of blobs(html)) walk(b, acc);
  for (const id of REMOVED) acc.delete(id);
  return acc;
}

/** [id, slug] of every extension listed in one sitemap shard. The slug is the start of the name (see slugName). */
export function shardEntries(xml: string): [string, string][] {
  return [...xml.matchAll(/<loc>https:\/\/chromewebstore\.google\.com\/detail\/([^/<]*)\/([a-p]{32})<\/loc>/g)].map((m): [string, string] => [m[2], m[1]]).filter(([id]) => !REMOVED.includes(id));
}

/** The sitemap cuts the name in a URL at this many characters. */
export const SLUG_MAX = 25;

/** A sitemap slug as words: "voice-input-for-claude-ch" -> "voice input for claude". A last word that may be cut is dropped. */
export function slugName(slug: string): string {
  let s = slug;
  try {
    s = decodeURIComponent(slug);
  } catch {
    /* keep as it is */
  }
  const words = s.toLowerCase().split("-").filter(Boolean);
  if ([...s].length >= SLUG_MAX) words.pop();
  return words.join(" ");
}

/** Shard URLs listed in the sitemap index. */
export function shardUrls(xml: string): string[] {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replaceAll("&amp;", "&"));
}
