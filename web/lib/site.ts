/**
 * What every page of the site shares, in one place: the outlet, the data loader, number formatting, the
 * tab title and moving to another page. Pages import these directly instead of being handed them.
 */
import { APP } from "../../src/config";
import { bindTips, createLoader, createSender, esc, Fragment, kept, pageSignal, type Child, type Router } from "../../lean";
import type { AccountPage } from "../../src/me";
import { me, over, seen } from "./me";

export { bindTips, esc, kept };

/** Where pages are drawn. */
export const app = document.getElementById("app")!;
/** Puts a page made with JSX on screen, in place of what was there. Empty parts (null, "", false) are left out. Once the day's uses are used up, the note that says so stays (components/login.tsx). */
export const show = (...parts: Child[]) => { if (!over.peek()) app.replaceChildren(Fragment({ children: parts })); };

/**
 * The summary the Worker wrote into the page for this term or extension (src/summary.ts), while it is on screen: the
 * reader's first view of a page opened by its address. It stays until the full page is drawn, and stays for good when
 * the data behind the page cannot be read (a crawler, which /data and /api are closed to).
 */
export const summaryOf = (id: string) => [...app.querySelectorAll<HTMLElement>(".summary")].find((el) => el.dataset.of === id) ?? null;

/**
 * Every JSON file of the site, read once and shared (lean/data.ts). A read made while a page is drawing belongs to
 * that page: leave the page early and the read stops waiting, so the page never lands on top of the next one.
 * Code that is not a page (the rail, the palette) reads with { signal: null }.
 */
// Ten minutes: a tab left open shows a new day's scan at the next page it opens (an unchanged file comes back as a
// short "not modified").
export const data = createLoader({ fetch: (url) => fetch(url).then(seen), signal: pageSignal, maxAge: 10 * 60_000 });
export const load = data.load;
/** Changes something on the server: always inside an action() (lean/send.ts). */
export const send = createSender({ loader: data, fetch: ((url: string, init?: RequestInit) => fetch(url, init).then(seen)) as typeof fetch });

/** fetch(), tied the same way to the page drawing when it is called (the data API, a CSV). */
export const request = (url: string, init: RequestInit = {}) => fetch(url, { signal: pageSignal(), ...init }).then(seen);

/** An answer of the Worker, or what it said was wrong. */
export async function ask<T>(url: string): Promise<T> {
  const r = await request(url);
  const body = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
  return body;
}

/** 1,234 below ten thousand, 12.3k above. */
export const fmt = (n: number | null | undefined) => {
  const v = Math.round(n ?? 0);
  if (v >= 1e6) return `${(v / 1e6).toFixed(1).replace(".0", "")}M`;
  return v >= 10000 ? `${(v / 1000).toFixed(1).replace(".0", "")}k` : v.toLocaleString("en-US");
};

/** The key that goes in the address of a feed; "" where the feeds are open to all. */
export const feedKey = async () => (me.peek().login === "on" && me.peek().user ? (await load<AccountPage>("/api/account")).feed : "");

export const q = encodeURIComponent;

/** The day `n` days ago, as 2026-12-24. */
export const ago = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

/** The tab's title: "<page> | Nichedawn", the name alone with none, or exactly t when whole. */
export const title = (t?: string, whole = false) => (document.title = whole && t ? t : t ? `${t} | Nichedawn` : "Nichedawn");

/** The folder of the site the app lives under: the landing page is at /, every page of the app under /app. Pages write their links from the app's root ("/terms"); the router puts this in front (lean/router.ts). */
export const BASE = APP;

let router: Router | null = null;
/** app.ts hands the router over once it is started. */
export const useRouter = (r: Router) => { router = r; };
/** Move to another page of the site, as a link would. */
export const go = (href: string) => router?.go(href);
/** Draw the page on screen again, after something it shows changed. */
export const redraw = () => router?.refresh();
