/** Parsing Chrome Web Store pages: the data sits in AF_initDataCallback JSON blobs, not in the markup. */
import { REMOVED } from "./config";
import type { Details, Item } from "./types";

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
    if (own) own.more = details(o as unknown[], o[0] as unknown[]);
  }
}

const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const link = (v: unknown) => (typeof v === "string" && /^https?:\/\/[^\s]+$/.test(v) && v.length <= 300 ? v : null);
const uniq = (a: string[]) => [...new Set(a)].sort();
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 200) : []);
/** A host pattern, as MV2 mixed them into the permissions: "<all_urls>" or anything with a scheme. */
const isHost = (p: string) => p === "<all_urls>" || p.includes("://");

/** Most sites kept for one extension: a few list hundreds. */
export const HOSTS_MAX = 100;

/** The manifest as the store keeps it: JSON, sometimes with comments, which Chrome allows. */
export function manifest(text: unknown): Record<string, unknown> | null {
  if (typeof text !== "string") return null;
  for (const t of [text, text.replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "")]) {
    try {
      const m = JSON.parse(t);
      if (m && typeof m === "object" && !Array.isArray(m)) return m as Record<string, unknown>;
    } catch {
      /* try without comments */
    }
  }
  return null;
}

/**
 * The rest of a detail page (see Details): `o` is the page's wrapper ([record, …, version (13), updated (14),
 * size (15), languages (16), …, related (22), …, support (26), lowest Chrome (27), …, privacy policy (33),
 * 1 when it offers in-app purchases (34)]), `r` its record,
 * whose 18th field is the extension's manifest.
 */
export function details(o: unknown[], r: unknown[]): Details {
  const m = manifest(r[18]) ?? {};
  const perms = strings(m.permissions);
  const scripts = Array.isArray(m.content_scripts) ? m.content_scripts.flatMap((c) => strings((c as { matches?: unknown })?.matches)) : [];
  const opt = [...strings(m.optional_permissions), ...strings(m.optional_host_permissions)];
  const mv = m.manifest_version;
  return {
    version: str(o[13]),
    size: str(o[15]) && /^[\d.]+\s?[KMG]?i?B$/.test(o[15] as string) ? (o[15] as string) : null,
    langs: Array.isArray(o[16]) ? o[16].length : null,
    mv: mv === 2 || mv === 3 ? mv : null,
    perms: uniq(perms.filter((p) => !isHost(p))),
    hosts: uniq([...perms.filter(isHost), ...strings(m.host_permissions), ...scripts]).slice(0, HOSTS_MAX),
    optional: uniq(opt),
    related: Array.isArray(o[22]) ? o[22].map((x) => (Array.isArray(x) && typeof x[0] === "string" && ID.test(x[0]) ? x[0] : null)).filter((x): x is string => !!x).slice(0, 20) : [],
    minChrome: str(o[27]) && /^[\d.]{1,20}$/.test(o[27] as string) ? (o[27] as string) : null,
    support: link(o[26]),
    privacy: link(o[33]),
    iap: o.length > 34 && (o[34] === null || typeof o[34] === "number") ? o[34] === 1 : null,
  };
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
