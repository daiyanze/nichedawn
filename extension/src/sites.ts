/** The preview's websites: counted from 2,099 real store pages, kept in the package. */
import { above, type SiteFacts } from "../../src/sites";
import { hostIn } from "../../src/sitehost";

export type Site = SiteFacts & { items: { id: string; name: string; users: number }[] };
export interface SiteRow { site: string; n: number; users: number; share: number }
interface SitesFile { board: SiteRow[]; sites: Record<string, Site>; alias: Record<string, string> }
let file: Promise<SitesFile> | null = null;
export const sitesFile = () => (file ??= fetch("sites.json").then((r) => r.json() as Promise<SitesFile>));
export function siteOf(f: SitesFile, typed: string): Site | null {
  const host = hostIn(typed);
  for (const s of host ? above(host) : []) { const x = f.sites[s] ?? f.sites[f.alias[s] ?? ""]; if (x) return x; }
  return null;
}
export const sitesPage = (site: string) => `https://staging.nichedawn.com/app/sites?s=${encodeURIComponent(site)}`;
export const compact = (n: number) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);
