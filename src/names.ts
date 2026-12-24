/**
 * The store's name list, as the instant check reads it: every extension id with the words of its name
 * (the full name when the scan has read its page, the sitemap slug otherwise) and, when known, its numbers.
 * The build writes it as a few text files under /data/names/ (scripts/build.ts); the Worker reads them.
 *
 * One line per extension: id, words, then for extensions the catalog knows: users, created, updated, last read day, name.
 * One that only the read of the whole store knows has users and created: old readings, too old to judge a term with, but
 * good enough to tell how the extensions with it did (fate.ts). It may end with the words of its full name that the
 * shortened address leaves out, so that fate.ts counts the same extensions here as in the build. Extensions that left the store are in a file of their own.
 */
import { toks } from "./check";
import { slugName } from "./cws";
import type { Tried } from "./fate";
import type { CatalogItem, Item } from "./types";

export const NAME_SHARDS = 8;

export interface NameRow {
  id: string;
  words: string;
  /** set when the scan has read the extension's page; `read` is the day it last did */
  item?: Item & { read: string };
  /** what is known of its users and launch, from whichever read */
  tried?: Tried;
  /** words of its full name that `words` lacks; only counted with, not judged with */
  more?: string;
}

const clean = (s: string) => s.replace(/[\t\n\r]+/g, " ");

export function nameShards(snap: Map<string, string>, catalog: Map<string, CatalogItem>, shards = NAME_SHARDS, known?: Map<string, Item>): string[] {
  const lines = [...snap].map(([id, slug]) => {
    const x = catalog.get(id);
    if (!x) {
      const k = known?.get(id), words: string[] = toks(slugName(slug));
      if (!k) return `${id}\t${words.join(" ")}`;
      const more = [...new Set(toks(k.name))].filter((w) => !words.includes(w)).join(" ");
      return [id, words.join(" "), k.users ?? "", k.created ?? "", ...(more ? [more] : [])].join("\t");
    }
    return [id, toks(x.name).join(" "), x.users ?? "", x.created ?? "", x.updated ?? "", x.read, clean(x.name)].join("\t");
  });
  const per = Math.ceil(lines.length / shards) || 1;
  return Array.from({ length: shards }, (_, k) => lines.slice(k * per, (k + 1) * per).join("\n"));
}

/** The extensions that were read and are not in the store any more: id, words, users, created. */
export const goneNames = (snap: Map<string, string>, known: Iterable<Item>): string =>
  [...known].filter((x) => !snap.has(x.id)).map((x) => [x.id, toks(x.name).join(" "), x.users ?? "", x.created ?? ""].join("\t")).join("\n");

const n = (v: string | undefined) => (v ? Number(v) : null);

export function parseNames(text: string): NameRow[] {
  const out: NameRow[] = [];
  for (const line of text.split("\n")) {
    if (!line) continue;
    const f = line.split("\t");
    const row: NameRow = { id: f[0], words: f[1] ?? "" };
    if (f.length >= 4) row.tried = { users: n(f[2]), created: n(f[3]) };
    if (f.length === 5) row.more = f[4];
    if (f.length >= 7) row.item = { id: f[0], name: f[6], users: n(f[2]), created: n(f[3]), updated: n(f[4]), read: f[5], rating: null, nr: null, site: null, cat: null };
    out.push(row);
  }
  return out;
}
