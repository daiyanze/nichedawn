/**
 * Publishers: the extensions each one has in the store, and who launches in bulk.
 * The build writes this as /data/devs.json from the whole store (the backfill, the re-reads and the catalog,
 * full.ts); it goes to nobody whole: the Worker gives the Publishers pages a page of it (lists.ts). Only publishers that launched something in the last DEVS.days
 * are listed (all of them would be 50,000 and 27 MB), each with its newest DEVS.listItems extensions;
 * a publisher's page asks the database for the rest (/api/dev).
 */
import { DEVS } from "./config";
import type { CatalogItem } from "./types";

export interface Dev {
  id: string;
  name: string | null;
  /** launched in the last DEVS.days days */
  recent: number;
  /** many recent launches with almost no users: likely generated listings */
  bulk: boolean;
  /** extensions in the store, and the most users any of them has */
  n: number;
  most: number;
  /** the newest DEVS.listItems */
  items: { id: string; name: string; users: number; created: number | null }[];
}

export function devIndex(catalog: Iterable<CatalogItem>, now: number, keep = DEVS.listItems): Dev[] {
  const by = new Map<string, Dev>();
  for (const x of catalog) {
    if (!x.pub?.id) continue;
    const d = by.get(x.pub.id) ?? by.set(x.pub.id, { id: x.pub.id, name: null, recent: 0, bulk: false, n: 0, most: 0, items: [] }).get(x.pub.id)!;
    d.name ??= x.pub.name;
    d.items.push({ id: x.id, name: x.name, users: x.users ?? 0, created: x.created });
  }
  const out: Dev[] = [];
  for (const d of by.values()) {
    if (d.items.length < 2) continue;
    d.n = d.items.length;
    d.most = Math.max(...d.items.map((i) => i.users));
    d.items.sort((a, b) => (b.created ?? 0) - (a.created ?? 0));
    const fresh = d.items.filter((i) => i.created && now - i.created <= DEVS.days * 86400);
    d.recent = fresh.length;
    const users = fresh.map((i) => i.users).sort((a, b) => a - b);
    d.bulk = fresh.length >= DEVS.bulkLaunches && users[Math.floor(users.length / 2)] < DEVS.bulkMedianUsers;
    if (!d.recent) continue;
    d.items = d.items.slice(0, keep);
    out.push(d);
  }
  return out.sort((a, b) => b.recent - a.recent || b.n - a.n || (a.id < b.id ? -1 : 1));
}
