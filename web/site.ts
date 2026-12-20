/**
 * What every page of the site shares, in one place: the outlet, the data loader, number formatting, the
 * tab title and moving to another page. Pages import these directly instead of being handed them.
 */
import { bindTips, createLoader, esc, kept, type Router } from "../lean";

export { bindTips, esc, kept };

/** Where pages are drawn. */
export const app = document.getElementById("app")!;

/** Every JSON file of the site, read once and shared (lean/data.ts). */
export const data = createLoader();
export const load = data.load;

/** 1,234 below ten thousand, 12.3k above. */
export const fmt = (n: number | null | undefined) => {
  const v = Math.round(n ?? 0);
  return v >= 10000 ? `${(v / 1000).toFixed(1).replace(".0", "")}k` : v.toLocaleString("en-US");
};

export const q = encodeURIComponent;

/** The tab's title: "<page> | Nichedawn", the name alone with none, or exactly t when whole. */
export const title = (t?: string, whole = false) => (document.title = whole && t ? t : t ? `${t} | Nichedawn` : "Nichedawn");

let router: Router | null = null;
/** app.ts hands the router over once it is started. */
export const useRouter = (r: Router) => { router = r; };
/** Move to another page of the site, as a link would. */
export const go = (href: string) => router?.go(href);
