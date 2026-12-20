/**
 * The site in three blocks, as the rail groups it. Each block lists its pages, the files a page reads (fetched
 * when a link to it is pointed at) and its palette entries. A page's code is downloaded the first time it is
 * opened (lean's lazy), so the first visit loads only the shell and the page it lands on.
 *
 * To add a page: one line in its block's routes, and a line in prefetch if its files are known from the address.
 */
import { defineFeature, lazy } from "../lean";
import { app, esc, go, q } from "./site";

const DAYS = "/data/index/days.json", TERMS = "/data/index/terms.json", PAYOFF = "/data/index/payoff.json", RECORD = "/data/record.json";
/** The files of the pages in `reads`, for the address pointed at. */
const reads = (map: Record<string, string[]>) => (u: URL) => map[u.pathname];

/** A page's own error view: the message where the page would be, with a way to try again. */
const pageError = (e: unknown) => {
  const text = e instanceof Error ? e.message : String(e);
  app.innerHTML = `<p class="err">Could not load the data: ${esc(text)}</p><p><a href="${esc(location.pathname + location.search)}">Try again</a></p>`;
};
/** Where a page waits on the database before it can draw, its shape stands in for it. */
const skeleton = () => `<div class="skel" role="status" aria-label="Loading…"><i></i><i></i><i></i><i></i><i></i></div>`;

/** Drawn for an address no page claims, as before: Today. */
export const home = lazy(() => import("./home"), "homePage");

export const decide = defineFeature({
  name: "Decide",
  routes: [
    ["/", home],
    ["/terms", lazy(() => import("./terms"), "termsPage")],
    ["/term", { page: lazy(() => import("./brief"), "termPage"), error: pageError }],
    ["/week", lazy(() => import("./more"), "weekPage")],
    ["/check", { page: lazy(() => import("./extras"), "checkPage"), error: pageError }],
  ],
  prefetch: reads({ "/": [DAYS, PAYOFF, RECORD], "/terms": [DAYS, TERMS], "/trends": [TERMS, DAYS], "/week": ["/data/weekly.json"], "/term": [TERMS, PAYOFF] }),
  palette: (raw) => (raw ? [{ group: "Search", label: "Check the idea", tail: raw, run: () => go(`/check?t=${q(raw)}`) }] : []),
});

export const evidence = defineFeature({
  name: "Evidence",
  routes: [
    ["/store", lazy(() => import("./store"), "storePage")],
    ["/items", lazy(() => import("./item"), "itemsPage")],
    // one extension is read from the database first: its shape stands in when that is slow
    ["/item", { page: lazy(() => import("./item"), "itemPage"), loading: skeleton, error: pageError }],
    ["/devs", lazy(() => import("./more"), "devsPage")],
    ["/dev", lazy(() => import("./more"), "devPage")],
    ["/record", lazy(() => import("./more"), "recordPage")],
    ["/replay", lazy(() => import("./more"), "replayPage")],
    ["/wins", lazy(() => import("./brief"), "winsPage")],
  ],
  prefetch: reads({ "/devs": ["/data/devs.json"], "/dev": ["/data/devs.json"], "/record": [RECORD, PAYOFF], "/replay": ["/data/index/replay.json"], "/wins": ["/data/index/wins.json", TERMS] }),
  palette: (raw) => (raw ? [{ group: "Search", label: "Search extensions for", tail: raw, run: () => go(`/items?q=${q(raw)}`) }] : []),
});

export const data = defineFeature({
  name: "Data",
  routes: [
    ["/agent", lazy(() => import("./agent"), "agentPage")],
    ["/export", lazy(() => import("./extras"), "exportPage")],
    ["/stats", lazy(() => import("./scanlog"), "overview")],
    ["/day/:day(\\d{4}-\\d{2}-\\d{2})", { page: lazy(() => import("./scanlog"), "dayPage"), error: pageError }],
    ["/method", lazy(() => import("./method"), "methodPage")],
  ],
  prefetch: (u) => {
    const day = u.pathname.match(/^\/day\/(\d{4}-\d\d-\d\d)$/);
    return day ? [DAYS, `/data/runs/${day[1]}/day.json`] : reads({ "/export": ["/data/feed.json", DAYS], "/stats": [DAYS] })(u);
  },
});
