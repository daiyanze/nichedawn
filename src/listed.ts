/**
 * What the store lists, small enough to hand out whole: the side panel compares the extensions a person has installed with
 * it on their own computer, so which ones they have is never sent anywhere (extension/src/installed.ts).
 *
 * The build writes it to /data/listed.bin (scripts/build.ts). The first four bytes are the day of the store list, in days
 * since 1970; then seven bytes for each extension, in the order of the ids: the first five bytes of its id and the day of its
 * last update as two bytes, 0 when it is not known. All numbers have their high byte first. Five bytes tell 400,000
 * extensions apart: the odds that an id outside the list passes for one in it are under one in a million.
 */
import type { CatalogItem } from "./types";

const HEAD = 4, KEY = 5, ROW = 7;
const DAY = 86400;

/** The first bytes of an id: its letters a to p are the digits of a number in base 16. */
function key(id: string): number {
  let n = 0;
  for (let i = 0; i < KEY * 2; i++) n = n * 16 + (id.charCodeAt(i) - 97);
  return n;
}
const isId = (id: string) => /^[a-p]{32}$/.test(id);

/**
 * The file. `snap` is the store's own list (its sitemap), which keeps some addresses whose page is gone: an extension on it
 * that no scan could ever read is left out, unless it is new that day (`fresh`) and simply not read yet. `removed` are the
 * ones taken off this site on request: they are still in the store, so they stay in here, without a date.
 */
export function listedFile(day: string, snap: Iterable<string>, known: Map<string, Pick<CatalogItem, "updated">>, fresh: Set<string>, removed: Iterable<string>): Uint8Array {
  const rows = new Map<number, number>();
  for (const id of removed) if (isId(id)) rows.set(key(id), 0);
  for (const id of snap) {
    if (!isId(id)) continue;
    const x = known.get(id);
    if (x || fresh.has(id)) rows.set(key(id), x?.updated ? Math.floor(x.updated / DAY) : 0);
  }
  const out = new Uint8Array(HEAD + rows.size * ROW), v = new DataView(out.buffer);
  v.setUint32(0, Date.parse(day + "T00:00:00Z") / 1000 / DAY);
  let at = HEAD;
  for (const [k, updated] of [...rows].sort((a, b) => a[0] - b[0])) {
    v.setUint8(at, Math.floor(k / 2 ** 32));
    v.setUint32(at + 1, k % 2 ** 32);
    v.setUint16(at + KEY, updated);
    at += ROW;
  }
  return out;
}

export interface Listed {
  /** the day of the store list */
  day: string;
  size: number;
  /** null: not in the list. Otherwise the day of its last update, or "" when that is not known. */
  find(id: string): string | null;
}

const iso = (days: number) => new Date(days * DAY * 1000).toISOString().slice(0, 10);

/** Reads the file; throws when it is not one, so that a cut or empty answer never reads as "none of these is in the store". */
export function readListed(buf: ArrayBuffer): Listed {
  const size = (buf.byteLength - HEAD) / ROW;
  if (size < 1 || !Number.isInteger(size)) throw new Error("not a store list");
  const v = new DataView(buf);
  const at = (i: number) => v.getUint8(HEAD + i * ROW) * 2 ** 32 + v.getUint32(HEAD + i * ROW + 1);
  return {
    day: iso(v.getUint32(0)),
    size,
    find(id) {
      if (!isId(id)) return null;
      const want = key(id);
      let lo = 0, hi = size - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1, k = at(mid);
        if (k === want) {
          const d = v.getUint16(HEAD + mid * ROW + KEY);
          return d ? iso(d) : "";
        }
        if (k < want) lo = mid + 1; else hi = mid - 1;
      }
      return null;
    },
  };
}
