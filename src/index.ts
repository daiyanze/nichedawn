/**
 * Cloudflare Worker: serves the result site. The scan runs elsewhere (`bun run scan`, daily in
 * GitHub Actions); the deploy copies its data into public/data/ and uploads it with the pages.
 * The site is public. A copy that sets the secret VIEW_PASSWORD makes every request need it: HTTP Basic with any
 * user name, or "Authorization: Bearer <password>" for clients that cannot do Basic (MCP clients, scripts).
 *
 * Besides the files: /api/terms and its like (terms and what the scans say about them, a page at a time: termlist.ts), /api/check?term= (the instant check, live.ts), /api/items?q=, /api/item?id= and /api/dev?id=
 * (extensions by name, id or publisher, from D1: items.ts), /icon/<id> (a redirect to the extension's icon on Google's image server), /api/board?kind= (new, gone and rising extensions, from D1: boards.ts), /api/devs, /api/dev, /api/ports, /api/sites (sites.ts), /api/sites/here (sitepanel.ts), /api/signals, /api/replay, /api/week and /api/alerts (a page of each list: lists.ts), /api/today (today.ts), /api/stores?term= (what Firefox has under a term, from D1: stores.ts), /api/firefox?id= (an extension's Firefox version and its low ratings: twin.ts), /feed.xml (alerts, alerts.ts), /api/follow?i= and /follow.xml?t=&i= (one visitor's followed terms and extensions, follow.ts), /mcp (mcp.ts) and /agent.md (how an agent adds /mcp: agent.ts).
 * /app/term and /app/item come with a public summary written in (summary.ts), and /sitemap.xml lists them.
 * /blog is plain HTML and an Atom feed the build made from Markdown (blog.ts).
 * /legal/terms and /legal/privacy are made the same way (legal.ts), and so are the pages for readers from a search engine or an AI answer:
 * /manual (manual.ts), /record (recordpage.ts), /report (report.ts; /report/<year>: yearpage.ts) and /llms.txt (llms.ts).
 * /api/request takes a publisher's request to have an entry corrected or removed (requests.ts).
 * /api/compare?ids= is a few extensions side by side (compare.ts).
 * /api/mine is the extensions on a person's own list beside those launched in the same days (mine.ts), and /api/listing compares one, or a draft, with the biggest of its term (listing.ts).
 * /api/wins is the extensions people built from a term here, as they sent them in (wins.ts).
 * /pricing says what Pro costs (pricing.ts), and /api/stripe hears from Stripe that it was paid (pro.ts).
 * /api/sponsor* is who sponsors the site, and how to become one (sponsors.ts).
 * Accounts: /api/me, /api/auth/* and /api/account* (account.ts), and /api/admin/* for administrators (admin.ts). rules.ts says who may use which feature
 * of the data and how often a day, as set on /app/admin/limits; gate.ts says which addresses are open to all whatever is set there.
 * /api/health says whether the databases answer (healthz.ts), for the status page: a Worker of its own (src/status), where /status leads.
 * /api/live is a WebSocket that tells open pages when a new version is up (updates.ts).
 * The site is at nichedawn.com; its earlier addresses send pages there (home.ts).
 * The staging copy runs this code too, under the rules of staging.ts.
 * The API paths are limited per visitor (limit.ts). Once a day a cron trigger checks that the scan arrived (watch.ts).
 */
import { accountApi, allowed, authApi, counting, countLimited, givenToken, identify, me, sweep, withCookies, type Caller } from "./account";
import { adminApi, type AdminEnv } from "./admin";
import { atom, type Alert } from "./alerts";
import { loginMode, type AuthEnv } from "./auth";
import { prototypePrompt, type Brief } from "./brief";
import { APP, CHECK, CONTACT, CREDITS, DEVS, LIST, NAMING } from "./config";
import { allBoard, board, boardQuery } from "./boards";
import { compare, COMPARE_MAX } from "./compare";
import { devItems, ensureTables, iconUrl, itemBrief, ItemError, itemPage, missingTable, searchItems, type Db } from "./items";
import { authorized, needs, OPEN_FILE, PANEL_PAGE, refusal } from "./gate";
import { checkTerm, CheckError, cleanTerm, type CheckDeps, type CheckResult } from "./live";
import { termsFromCsv, type Term, type TermAnswer, type TermHistory } from "../web/lib/model";
import { limited, network, SUMMARY_PAGE, visitor, type LimitEnv } from "./limit";
import { itemSummary, ORIGIN, termSummary, withSummary, type Summary } from "./summary";
import { agentMarkdown, TOKEN } from "./agent";
import { blogFile } from "./blog";
import { legalFile } from "./legal";
import { landingPrices, PRICING, pricingFile, pricingLang, pricingPage } from "./pricing";
import { isSelling, offerFor, openOffer, overCredits, saleNow, soldNow, stripeHook, sweepPro, withDays, type ProEnv } from "./pro";
import { withSelling, withSponsoring } from "./selling";
import { bySwitch, homeOf, sitemapWithout, stoppedPath, withoutLinks } from "./switches";
import { isAppPage, lostFile, wantsLostPage } from "./lost";
import { frontMatter, type DocEntry } from "../lean/markdown";
import { manualAgain, manualFile, manualSource, MANUAL } from "./manual";
import { recordFile, RECORD_PAGE } from "./recordpage";
import { movedReport, weeklyFile } from "./report";
import { yearFile } from "./yearpage";
import { signals } from "./signals";
import { hiddenFor, isSponsoring, sponsorApi, sponsorOverdue, sweepSponsors } from "./sponsors";
import { busyKey, setBusy, storePage, storeReader } from "./storepage";
import { mailOff, sweepMailings } from "./mailing";
import { sendWeekly, sweepWeekly } from "./weeklymail";
import { sweepWins, winsPage } from "./wins";
import { checkListing, ListingError } from "./listing";
import { alikePage } from "./alike";
import { minePage, mostOf } from "./mine";
import { overdue, requestApi, sweepRequests } from "./requests";
import { followAtom, followItems, itemEntries, parseFollow, sortEntries, termDays, termEntries } from "./follow";
import { featuresOf, givesRows, internal, isDay, PAGED, ROW_TOOLS, ROWS_HEADER, rowsIn, TERM_TOOLS, TOOL_OF, useAt } from "./features";
import type { Feature, OverCredits, Rules } from "./me";
import { giveBack, takeBack, takeCredits } from "./credits";
import { asPro, capOf, capOver, dayOver, endedText, limitOf, liveSpent, mcpNeedsToken, offNow, overText, rowsOver, rowsText, rulesOf, sweepVisitors, takeRows, takesPro, Use, type Counting, type RowsOver } from "./rules";
import { sweepSeen, takeTerms } from "./seen";
import { handed, marksPage, offers, SHOWN, termsPage } from "./termlist";
import { alertsPage, devPage, devRow, devsPage, portInsPage, portsPage, replayPage, signalsPage, weekPage, type PortsAnswer } from "./lists";
import type { Dev } from "./devs";
import type { Replay } from "./replay";
import { todayPage, type Today, type TodayAnswer } from "./today";
import type { Weekly } from "./weekly";
import { health } from "./healthz";
import { digest } from "./digest";
import { HOME, moved, STATUS_PAGE } from "./home";
import { handleMcp, type Tool } from "./mcp";
import { parseNames } from "./names";
import { fateSays, type Fates, type StoreFate } from "./fate";
import { readPortIns } from "./portins";
import { listSetOf } from "./listset";
import { nameSetOf } from "./nameset";
import { checkName, NamingError } from "./naming";
import { portSetOf } from "./portset";
import { fewIn, fewOf, type FewFile } from "./few";
import { fewSetOf } from "./fewset";
import { withReread } from "./reread";
import { rereadSetOf } from "./rereadset";
import { boardPage, coverageOf, readBoard, readSite, sitePage, SITES_SCHEMA, suggestSites } from "./sites";
import { hostIn } from "./sitehost";
import { readExtra, readIcons, shownIn, sitePanel } from "./sitepanel";
import { siteSetOf } from "./siteset";
import { ports, STORES_SCHEMA, termStores } from "./stores";
import { beside } from "./beside";
import { firefoxOf } from "./twin";
import type { DayData, DayMeta, Item, TermIndex } from "./types";
import { alarm } from "./alarm";
import { sweepTrials, trialSaid } from "./trial";
import { counted, monitor, sweepTraffic, tally, hourAlarm } from "./traffic";
import { mark, unmarked } from "./mark";
import { staged, stopped, type StageEnv } from "./staging";
import { announce, live, type UpdatesEnv } from "./updates";
import type { NameFiles } from "./search";
import { featureOf, used } from "./usage";
import { send, watch, type WatchEnv } from "./watch";

export interface Env extends WatchEnv, LimitEnv, AuthEnv, AdminEnv, ProEnv, UpdatesEnv, StageEnv {
  ASSETS: Fetcher;
  /** optional: when set, every page and answer needs it (a private copy); the public site has none */
  VIEW_PASSWORD?: string;
  /** "off": the instant check reads no store pages and answers from the catalog only */
  LIVE_CHECK?: string;
  /** Resend's key, for the scheduled mail (weeklymail.ts); without it none goes out */
  RESEND_KEY?: string;
  /** the scan's D1 database; without it the extension lookups answer 503 */
  DB?: Db;
}

/** One answer per address for an hour (or what `seconds` says for this answer): the tables change once a day. `make` gives null for an extension the scan has not read. */
async function cached(req: Request, ctx: ExecutionContext | undefined, make: () => Promise<unknown>, seconds: (body: unknown) => number = () => 3600): Promise<Response> {
  const key = new Request(new URL(req.url).toString());
  const hit = await caches.default.match(key);
  if (hit) return hit;
  const body = await make();
  if (body === null) return Response.json({ error: "The scan has not read this extension." }, { status: 404 });
  const res = Response.json(body, { headers: { "Cache-Control": `max-age=${seconds(body)}`, [ROWS_HEADER]: String(rowsIn(body)) } });
  const save = caches.default.put(key, res.clone());
  if (ctx) ctx.waitUntil(save);
  else await save;
  return res;
}

/** An empty answer about the other stores is kept this long only: the day's read may land a minute later, and an hour of "none yet" hides it. */
const EMPTY_SECONDS = 300;

async function items(req: Request, url: URL, env: Env, ctx?: ExecutionContext): Promise<Response> {
  const db = env.DB;
  if (!db) return Response.json({ error: "The extension database is not connected." }, { status: 503 });
  return fromDb(db, url.pathname, async () => {
    if (url.pathname === "/api/board") return await cached(req, ctx, () => board(db, url.searchParams.get("kind") ?? "", url.searchParams.get("days") ?? "", url.searchParams.get("sort") ?? "", boardQuery(url.searchParams)));
    if (url.pathname === "/api/items") return await cached(req, ctx, async () => ({ items: await searchItems(db, url.searchParams.get("q") ?? "", () => nameFiles(env, url.origin)) }));
    if (url.pathname === "/api/stores") {
      // kept under the conditions it was made with, so that others make a new answer
      const { set, at } = await portSetOf(env), key = new URL(url);
      key.searchParams.set("set", String(at ?? 0));
      return await cached(new Request(key), ctx, async () => ({ stores: await termStores(db, url.searchParams.get("term") ?? "", set.firefox) }), (b) => ((b as { stores: unknown[] }).stores.length ? 3600 : EMPTY_SECONDS));
    }
    if (url.pathname === "/api/firefox") return await cached(req, ctx, () => firefoxOf(db, url.searchParams.get("id") ?? ""), (b) => { const f = (b as Awaited<ReturnType<typeof firefoxOf>>).firefox; return f?.ratings && !f.low ? EMPTY_SECONDS : 86400; });
    if (url.pathname === "/api/compare") return await cached(req, ctx, () => compare(db, url.searchParams.get("ids") ?? ""));
    if (url.pathname === "/api/follow") return await cached(req, ctx, async () => ({ items: await followItems(db, parseFollow(url.searchParams).ids) }));
    if (url.pathname === "/api/item/here") return await cached(req, ctx, () => beside(db, url.searchParams.get("id") ?? ""));
    // kept under the conditions of the line about few ratings, so that others make a new answer
    const id = url.searchParams.get("id") ?? "", { set, at } = await fewSetOf(env), key = new URL(url);
    key.searchParams.set("few", String(at ?? 0));
    return await cached(new Request(key), ctx, async () => { const page = await itemPage(db, id); return page && { ...page, few: fewOf(await fewFileOf(env, url.origin), id, set) }; });
  });
}

/** An answer read from D1, or what the database said instead. */
async function fromDb<T>(db: Db, path: string, answer: () => Promise<T>): Promise<T | Response> {
  try {
    try {
      return await answer();
    } catch (e) {
      // deployed before the scan made the store-wide tables: make them (empty) and answer again
      if (!missingTable(e)) throw e;
      await ensureTables(db, ["/api/stores", "/api/ports", "/api/firefox"].includes(path) ? STORES_SCHEMA : path.startsWith("/api/sites") ? SITES_SCHEMA : undefined);
      return await answer();
    }
  } catch (e) {
    if (e instanceof ItemError) return Response.json({ error: e.message }, { status: 400 });
    // say what the database said: the page shows it, where a bare 500 would say nothing
    console.error(e);
    return Response.json({ error: `The database could not answer: ${String((e as Error)?.message ?? e).slice(0, 300)}` }, { status: 500 });
  }
}

/** A list as the database gives it, kept whole for an hour (or `seconds`) inside the Worker only: every page, order and filter of it is made from this one, not asked of D1 again. */
async function wholeList<T>(url: URL, ctx: ExecutionContext, name: string, make: () => Promise<T>, seconds: (v: T) => number = () => 3600): Promise<T> {
  const key = new Request(`${url.origin}/_internal/list/${name}`), hit = await caches.default.match(key);
  if (hit) return hit.json();
  const v = await make();
  ctx.waitUntil(caches.default.put(key, Response.json(v, { headers: { "Cache-Control": `max-age=${seconds(v)}` } })));
  return v;
}

const LIST_ANSWERS = new Set(["/api/devs", "/api/dev", "/api/ports", "/api/sites", "/api/sites/here", "/api/sites/like", "/api/signals", "/api/replay", "/api/week", "/api/alerts", "/api/today"]);
/**
 * One page of a list that the build wrote or the database gives (lists.ts), and what Today shows of its own (today.ts). The files behind
 * them go to nobody whole (features.ts). A browser keeps a page for an hour, so going back to it is no use.
 */
async function listAnswer(url: URL, env: Env, ctx: ExecutionContext, show: ShowTerms, admin = false): Promise<Response | RowsOver> {
  const { origin, pathname, searchParams: p } = url, db = env.DB, today = new Date().toISOString().slice(0, 10);
  const page = (body: { rows: unknown[] } | TodayAnswer | null, seconds = 3600) => Response.json(body, { headers: { "Cache-Control": `private, max-age=${seconds}`, [ROWS_HEADER]: String(!body ? 0 : "rows" in body ? body.rows.length : body.rising.length + body.open.length) } });
  const read = <T>(name: string, fallback: T) => kept(env, name, () => json<T>(env, origin, `/data/${name}`, fallback));
  const devs = () => kept(env, "devs", async () => (await json<Dev[]>(env, origin, "/data/devs.json", [])).map(devRow));
  // a site without a scan has "null" in these files
  if (pathname === "/api/today") { const t = await read<Today | null>("today.json", null); return page(t?.platforms ? todayPage(t, p.get("host") ?? "") : null); }
  if (pathname === "/api/week") { const w = await read<Weekly | null>("weekly.json", null); return page(w?.terms ? await weekPage(w, p) : null); }
  if (pathname === "/api/replay") { const r = await read<Replay | null>("index/replay.json", null); return page(r?.rows ? await replayPage(r, p) : null); }
  if (pathname === "/api/alerts") return page(await alertsPage(await read<Alert[]>("feed.json", []), p));
  if (pathname === "/api/devs") return page(await devsPage(await devs(), p));
  if (!db) return Response.json({ error: "The extension database is not connected." }, { status: 503 });
  return fromDb(db, pathname, async () => {
    if (pathname === "/api/signals") return page(await signalsPage(await wholeList(url, ctx, `signals?day=${today}`, () => signals(db, today)), p));
    if (pathname === "/api/dev") {
      const id = p.get("id") ?? "", [items, all] = await Promise.all([wholeList(url, ctx, `dev?id=${encodeURIComponent(id)}`, () => devItems(db, id)), devs()]);
      return page(await devPage(items, all.find((d) => d.id === id) ?? null, p, today, DEVS.days));
    }
    if (pathname === "/api/sites/like") return Response.json(await suggestSites(db, p.get("q") ?? "", (await siteSetOf(env)).set.skip), { headers: { "Cache-Control": "private, max-age=3600" } });
    if (pathname === "/api/sites/here") {
      const { set, at } = await siteSetOf(env), coverage = await coverageOf(db, set), host = (hostIn(p.get("s") ?? "") ?? "").slice(0, 253);
      if (!host) return Response.json({ error: "Give a website like example.com." }, { status: 400 });
      // the finished answer is kept, not the site's whole list: that can be thousands of extensions, read again at every press of the icon
      const body = await wholeList(url, ctx, `here?s=${encodeURIComponent(host)}&day=${coverage.day ?? ""}&set=${at ?? 0}`, async () => { const whole = await readSite(db, host); const p = sitePanel(whole, await readExtra(db, whole), host, coverage, set); return { ...p, icons: await readIcons(db, shownIn(p)) }; }, () => (coverage.day ? 3600 : EMPTY_SECONDS));
      return Response.json(body, { headers: { "Cache-Control": `private, max-age=${coverage.day ? 3600 : EMPTY_SECONDS}`, [ROWS_HEADER]: String(rowsIn(body)) } });
    }
    if (pathname === "/api/sites") {
      const { set } = await siteSetOf(env), coverage = await coverageOf(db, set), asked = p.get("s") ?? "", day = coverage.day ?? "", held = admin ? 0 : coverage.day ? 3600 : EMPTY_SECONDS;
      // kept by the day they were counted on, before any condition is applied
      if (!asked.trim()) return page(await boardPage(await wholeList(url, ctx, `sites?day=${day}`, () => readBoard(db), () => (day ? 3600 : EMPTY_SECONDS)), coverage, set, p), held);
      const site = (hostIn(asked) ?? asked.trim().toLowerCase()).slice(0, 253);
      return page(await sitePage(await wholeList(url, ctx, `site?s=${encodeURIComponent(site)}&day=${day}`, () => readSite(db, site), () => (day ? 3600 : EMPTY_SECONDS)), asked, coverage, set, p), held);
    }
    // a list is kept under the conditions it was made with. An administrator's browser keeps no page, to show what a change of them does
    const { set, at } = await portSetOf(env), long = (x: { rows: unknown[] }) => (x.rows.length ? 3600 : EMPTY_SECONDS), held = (x: { rows: unknown[] }) => (admin ? 0 : long(x));
    if (p.get("to") === "chrome") {
      const only = await wholeList(url, ctx, `portins?set=${at ?? 0}`, () => readPortIns(db, set.chrome), long);
      return page(await portInsPage(only, p, set.chrome), held(only));
    }
    const list = await wholeList(url, ctx, `ports?set=${at ?? 0}`, () => ports(db, set.firefox), long), body = await portsPage(list, p, set.firefox);
    // its rows are terms and what the scan says of them
    return (await show(body.rows.map((r) => r.term), false)) ?? page(body, held(list));
  });
}

/**
 * /icon/<id>?s=32|64|128: a redirect to the extension's icon on Google's image server (only its address is in D1),
 * so any list with an id can show it. 404 when the scan has not seen one; the page then shows an empty tile.
 */
async function icon(req: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  const key = new Request(url.toString());
  const hit = await caches.default.match(key);
  if (hit) return hit;
  let to: string | null = null;
  try {
    if (env.DB) to = await iconUrl(env.DB, url.pathname.slice("/icon/".length), Number(url.searchParams.get("s")));
  } catch (e) {
    if (!missingTable(e)) console.error(e);
  }
  const res = to
    ? new Response(null, { status: 302, headers: { Location: to, "Cache-Control": "max-age=86400" } })
    : new Response(null, { status: 404, headers: { "Cache-Control": "max-age=3600" } });
  ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}

/** A term's brief from the latest scan that checked it, or null. The store is never asked: a crawler must not start a live check. */
async function briefOf(env: Env, origin: string, term: string): Promise<{ brief: Brief; day: string } | null> {
  const idx = await json<TermIndex>(env, origin, "/data/index/terms.json", {});
  const day = Object.hasOwn(idx, term) ? Object.keys(idx[term]).sort().pop() : undefined;
  if (!day) return null;
  const briefs = await json<Record<string, Brief>>(env, origin, `/data/runs/${day}/briefs.json`, {});
  return Object.hasOwn(briefs, term) ? { brief: briefs[term], day } : null;
}

const TERM_ANSWERS = new Set(["/api/term", "/api/terms", "/api/marks", "/api/readings", "/api/suggest", "/api/names"]);
/** The lists of a deploy, read out of their files once while the Worker lives: a page of one is asked for again and again. */
const readLists = new WeakMap<Fetcher, Map<string, Promise<unknown>>>();
function kept<T>(env: Env, key: string, make: () => Promise<T>): Promise<T> {
  const had = readLists.get(env.ASSETS) ?? new Map<string, Promise<unknown>>();
  readLists.set(env.ASSETS, had);
  let p = had.get(key) as Promise<T> | undefined;
  if (!p) {
    // a few days at most, or somebody paging through the past fills the memory
    if (had.size >= 13) had.delete(had.keys().next().value!);
    had.set(key, (p = make()));
    // what could not be read is read again the next time
    p.then((v) => { if (!v || (typeof v === "object" && !Object.keys(v).length)) had.delete(key); }, () => had.delete(key));
  }
  return p;
}
const readings = (env: Env, origin: string) => kept(env, "terms.json", () => json<TermIndex>(env, origin, "/data/index/terms.json", {}));
/** Each term's status and score day by day, for its page and the score column of the lists. */
const historyOf = (env: Env, origin: string) => kept(env, "history.json", () => json<TermHistory>(env, origin, "/data/index/history.json", {}));
/** The terms of one scan, or without a day every term as of its latest scan; null when there is no such list. */
const listOf = (env: Env, origin: string, day?: string) => kept(env, day ?? "latest", async (): Promise<Term[] | null> => {
  const f = await file(env, origin, day ? `/data/runs/${day}/judged.csv` : "/data/index/latest.csv");
  return f && termsFromCsv(await f.text());
});
/** How the extensions with each term did (fate.ts), counted by the build. */
const fatesOf = (env: Env, origin: string) => kept(env, "fates.json", () => json<Fates | null>(env, origin, "/data/index/fates.json", null));
const fateIn = (all: Fates | null, term: string) => (all?.terms && Object.hasOwn(all.terms, term) ? all.terms[term] : null);
/** The extensions with many users and few ratings (few.ts), counted by the build. */
const fewFileOf = (env: Env, origin: string) => kept(env, "few.json", () => json<FewFile | null>(env, origin, "/data/index/few.json", null));
/** Those of them among a brief's biggest extensions. */
const fewOfBrief = async (env: Env, origin: string, b: Brief) => fewIn(await fewFileOf(env, origin), b.rivals.map((r) => r.id), (await fewSetOf(env)).set);
const scanDays = async (env: Env, origin: string) => Object.keys(await kept(env, "days.json", () => json<Record<string, DayMeta>>(env, origin, "/data/index/days.json", {}))).sort();

/**
 * What the scans say about terms, a part at a time (termlist.ts), since the files with all of it go to nobody (features.ts):
 * /api/terms, a page of the Explore lists; /api/marks, of those on Today; /api/term?t=, one term: its brief, its days and its row;
 * /api/readings?t=a,b, the days of the terms somebody follows; /api/suggest?q=&t=a,b, terms to
 * follow that are not among these; /api/names, only what the terms are. `show` counts the terms that go out.
 */
async function termAnswer(url: URL, env: Env, show: ShowTerms): Promise<Response | RowsOver> {
  const { origin, pathname, searchParams: p } = url, headers = { "Cache-Control": "private, max-age=3600" };
  const bad = (error: string, status = 400) => Response.json({ error }, { status });
  const idx = await readings(env, origin);
  if (pathname === "/api/names") return Response.json(Object.keys(idx).sort(), { headers });
  if (pathname === "/api/readings") {
    const days = parseFollow(p).terms.map((t) => [t, termDays(idx, t)] as const).filter(([, d]) => Object.keys(d).length);
    return (await show(days.map(([t]) => t), false)) ?? Response.json(Object.fromEntries(days), { headers });
  }
  if (pathname === "/api/suggest") {
    const list = offers(idx, p.get("q") ?? "", parseFollow(p).terms);
    // a box that offers nothing more is no reason to take the page away
    return Response.json((await show(list.map((x) => x.term), false)) ? [] : list, { headers });
  }
  if (pathname === "/api/term") {
    const term = (p.get("t") ?? "").trim().toLowerCase();
    if (!term) return bad("Give a term.");
    const [got, history, latest, tried] = await Promise.all([briefOf(env, origin, term), historyOf(env, origin), listOf(env, origin), fatesOf(env, origin)]);
    const body: TermAnswer = {
      day: got?.day ?? null, brief: got?.brief ?? null, history: Object.hasOwn(history, term) ? history[term] : {},
      days: Object.hasOwn(idx, term) ? idx[term] : {}, row: latest?.find((t) => t.term === term) ?? null,
      fate: fateIn(tried, term), store: tried?.store ?? null, few: got && (await fewOfBrief(env, origin, got.brief)),
    };
    const over = Object.keys(body.days).length ? await show([term], false) : null;
    return over ?? Response.json(body, { headers: { ...headers, [ROWS_HEADER]: String(rowsIn(body)) } });
  }
  const days = await scanDays(env, origin), latest = days[days.length - 1];
  if (pathname === "/api/marks") {
    const scans = await Promise.all(days.slice(-SHOWN.scans).reverse().map(async (day) => ({ day, terms: (await listOf(env, origin, day)) ?? [] })));
    const body = marksPage(p, scans, latest, idx, await historyOf(env, origin));
    return (await show(handed(body), false)) ?? Response.json(body, { headers });
  }
  const all = p.get("scope") === "all", day = p.get("day") || latest;
  if (!day) return bad("No finished scan yet.", 404);
  if (!all && !days.includes(day)) return bad("No scan that day.", 404);
  const before = days[days.indexOf(day) - 1];
  const [list, was, hist] = await Promise.all([listOf(env, origin, all ? undefined : day), !all && before ? listOf(env, origin, before) : null, historyOf(env, origin)]);
  if (!list) return bad("The terms of that scan are not kept any more.", 404);
  const body = termsPage(p, list, was, idx, hist, all ? undefined : day);
  return (await show(handed(body), false)) ?? Response.json(body, { headers });
}

/**
 * /app/term?t= and /app/item?id=: the app shell with the public summary in it (summary.ts), the same for every visitor.
 * The summary is kept an hour, the shell is not, so a deploy shows at once. When the data cannot be read the shell goes
 * out as it is, without telling search engines to drop the page.
 */
async function summaryPage(req: Request, url: URL, env: Env, ctx: ExecutionContext, off: Feature[]): Promise<Response> {
  const shell = bySwitch(await (await env.ASSETS.fetch(new Request(url.origin + APP))).text(), off);
  const answer = (body: string) => new Response(body, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=0, must-revalidate" } });
  const isTerm = url.pathname.startsWith(`${APP}/term`);
  // as the pages read their address (web/pages/term.tsx, item.tsx)
  const what = isTerm ? (url.searchParams.get("t") ?? "").trim().toLowerCase() : url.searchParams.get("id") ?? "", lang = isTerm && url.searchParams.get("lang") === "zh" ? "zh" : "en";
  try {
    const key = new Request(`${url.origin}/_internal/summary/${isTerm ? "term" : "item"}?v=2&lang=${lang}&of=${encodeURIComponent(what)}`);
    const hit = await caches.default.match(key);
    let s = hit ? ((await hit.json()) as Summary) : null;
    if (hit) { /* made within the hour */ }
    else if (isTerm) {
      const b = what ? await briefOf(env, url.origin, what) : null;
      s = b && termSummary(b.brief, b.day, lang);
    } else {
      if (!env.DB) return answer(shell);
      const x = await itemBrief(env.DB, what);
      s = x && itemSummary(x);
    }
    if (s && !hit) ctx.waitUntil(caches.default.put(key, Response.json(s, { headers: { "Cache-Control": "max-age=3600" } })));
    // the small extensions search engines are told to leave are nine in ten of the store: read one by one they would be a way
    // around every login, so a connection gets a day's rows of them. The pages meant to be found are never counted
    if (s && !s.index && !isTerm && loginMode(env) !== "off") {
      const { rules, unread } = await rulesOf(env);
      if (unread || (await takeRows(req, env, rules, null, 1, false)) !== null) s = null;
    }
    return answer(withoutLinks(withSummary(shell, s, url.origin), off, url.origin));
  } catch (e) {
    console.error("summary:", e);
    return answer(shell);
  }
}

const nothing = () => new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
/** A file as a browser asked for it. The asset store answers a missing one with the app shell: that is a 404. */
async function asset(req: Request, env: Env): Promise<Response> {
  const r = await env.ASSETS.fetch(req);
  return (r.headers.get("Content-Type") ?? "").startsWith("text/html") ? nothing() : r;
}

/** A data file the build wrote, or null when it is not there (the assets answer a missing file with the app shell). */
async function file(env: Env, origin: string, path: string): Promise<Response | null> {
  const r = await env.ASSETS.fetch(new Request(origin + path));
  return r.ok && !(r.headers.get("Content-Type") ?? "").startsWith("text/html") ? r : null;
}
const json = async <T>(env: Env, origin: string, path: string, fallback: T): Promise<T> => ((await (await file(env, origin, path))?.json()) as T) ?? fallback;

/** Which file has a word, kept for as long as this Worker runs: a new build is a new Worker. */
const grams = new WeakMap<Fetcher, Uint8Array>();
/** The names for a search (search.ts), or null where the build wrote none. */
async function nameFiles(env: Env, origin: string): Promise<NameFiles | null> {
  let g = grams.get(env.ASSETS);
  if (!g) {
    g = new Uint8Array((await (await file(env, origin, "/data/names/grams.bin"))?.arrayBuffer()) ?? []);
    if (g.length !== NAMING.slots * 8) return null;
    grams.set(env.ASSETS, g);
  }
  return { full: NAMING.shards + 1, grams: g, text: async (k) => (await file(env, origin, `/data/names/${k < NAMING.shards ? `full-${k}` : "left"}.txt`))?.text() ?? null };
}

/** /follow.xml?t=&i=: the Atom feed of one visitor's list (follow.ts), kept an hour per address like the API answers. */
async function followFeed(req: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  const key = new Request(url.toString());
  const hit = await caches.default.match(key);
  if (hit) return hit;
  const { terms, ids } = parseFollow(url.searchParams);
  const days = Object.keys(await json<Record<string, unknown>>(env, url.origin, "/data/index/days.json", {})).sort();
  const today = days[days.length - 1] ?? new Date().toISOString().slice(0, 10);
  const idx = terms.length ? await json<TermIndex>(env, url.origin, "/data/index/terms.json", {}) : {};
  let items: Awaited<ReturnType<typeof followItems>> = [];
  if (ids.length && env.DB) {
    try { items = await followItems(env.DB, ids, today); } catch (e) { if (!missingTable(e)) throw e; }
  }
  const body = followAtom(sortEntries([...termEntries(idx, terms, today), ...itemEntries(items, today)]), url.origin, url.toString());
  const res = new Response(body, { headers: { "Content-Type": "application/atom+xml; charset=utf-8", "Cache-Control": "max-age=3600", [ROWS_HEADER]: String(items.length) } });
  ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}

/** One store page for the instant check: names only, as in the daily scan. */
const detail = async (id: string): Promise<Item | null> => { const x = await storePage(id); return x && { ...x, desc: null }; };

async function check(raw: string, env: Env, origin: string, ctx?: ExecutionContext): Promise<CheckResult> {
  const term = cleanTerm(raw);
  const index = await json<{ day: string; shards: number; store?: StoreFate }>(env, origin, "/data/names/index.json", { day: "", shards: 0 });
  // one answer per term and name list: the store is asked once a day at most. `v` goes up when the answer has new parts
  const key = new Request(`${origin}/api/check?term=${encodeURIComponent(term)}&day=${index.day}&live=${env.LIVE_CHECK ?? "on"}&v=3`);
  const hit = await caches.default.match(key);
  if (hit) return hit.json();
  const cooling = !!(await caches.default.match(busyKey(origin))), spent = !cooling && env.LIVE_CHECK !== "off" && (await liveSpent(env));
  const deps: CheckDeps = {
    now: Date.now() / 1000,
    detail: env.LIVE_CHECK === "off" || cooling ? undefined : detail,
    spent,
    async names() {
      const text = async (f: string) => (await file(env, origin, `/data/names/${f}.txt`))?.text() ?? "";
      const [gone, ...parts] = await Promise.all([text("gone"), ...Array.from({ length: index.shards }, (_, k) => text(String(k)))]);
      return { day: index.day, rows: parts.flatMap(parseNames), gone: parseNames(gone), store: index.store ?? null };
    },
  };
  const out = await checkTerm(term, deps);
  if (cooling) out.busy = true;
  if (out.read) tally(env)?.add("live", out.read);
  const saves = [caches.default.put(key, Response.json(out, { headers: { "Cache-Control": `max-age=${out.partial || out.busy || out.capped ? CHECK.partialCacheSeconds : CHECK.cacheSeconds}` } }))];
  if (out.busy && !cooling) {
    tally(env)?.add("store");
    console.warn(`store throttled the instant check for "${term}"; no store reads for ${CHECK.busyMinutes} minutes`);
    saves.push(setBusy(origin));
  }
  const save = Promise.all(saves);
  if (ctx) ctx.waitUntil(save);
  else await save;
  return out;
}

/** A check answered from the last scan alone, since the site has read enough of the store today, takes no credits. */
const worth = <T extends object>(r: T, spent?: Spent | null): T => { if ((r as { capped?: boolean }).capped) spent?.unpay(); return r; };
/** `spend` counts an instant check for the person too: it costs the same as one made on the site. */
function tools(env: Env, origin: string, off: Feature[], ctx?: ExecutionContext, spend?: Spend): Tool[] {
  const judge = async (raw: string) => { const t = cleanTerm(raw); const spent = await spend?.("check"); return worth(await check(t, env, origin, ctx), spent); };
  const days = () => json<Record<string, DayMeta>>(env, origin, "/data/index/days.json", {});
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const term = { type: "string", description: "A search term, e.g. \"claude export\"" }, checks = !off.includes("check");
  const nth = { type: "number", description: "Which page, from 0" }, only = (page: unknown) => new URLSearchParams({ page: String(Number(page) || 0) });
  const all: Tool[] = [
    { name: "list_days", description: "The scanned days with their counts (new extensions, terms checked, GO, WATCH, top term).",
      inputSchema: { type: "object", properties: {} }, run: days },
    { name: "get_day", description: "One day's GO and WATCH terms with reasons and entrants, plus the day's openings (delisted or stale leaders). Defaults to the latest day.",
      inputSchema: { type: "object", properties: { day: { type: "string", description: "YYYY-MM-DD" } } },
      async run(a) {
        const day = str(a.day) || Object.keys(await days()).sort().pop() || "";
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("No such day.");
        const d = await json<DayData | null>(env, origin, `/data/runs/${day}/day.json`, null);
        if (!d) throw new Error(`No scan for ${day}.`);
        return { ...d, verdicts: d.verdicts.filter((v) => v.verdict !== "SKIP") };
      } },
    { name: "get_term", description: "The history of a term the scan has checked: per day, the number of new entrants, their users, the leader's users, extensions with 10k+ users, verdict and score.",
      inputSchema: { type: "object", properties: { term }, required: ["term"] },
      async run(a) {
        const byDay = (await json<TermIndex>(env, origin, "/data/index/terms.json", {}))[str(a.term).toLowerCase().trim()];
        if (!byDay) throw new Error(`The scan has not checked this term.${checks ? " Use check_term." : ""}`);
        return Object.entries(byDay).sort().map(([day, [entrants, users, leader_users, n_10k_plus, v, score, rule = 1]]) =>
          ({ day, entrants, users, leader_users, n_10k_plus, verdict: { G: "GO", W: "WATCH", S: "SKIP" }[v] ?? v, score, rule }));
      } },
    { name: "get_brief", description: `The one-page brief of a term (timing, the biggest extensions with it, what they leave open, words rivals use), how the extensions that already have the term in their name did (earlier: how many have under 100 users, 100 to 999, 1,000 or more, how many left the store, and of those out for a year how many still have under 100), and a ready prompt for a coding agent to build a first version. Uses the latest scan${checks ? ", or the instant check for a term no scan has checked" : ""}.`,
      inputSchema: { type: "object", properties: { term }, required: ["term"] },
      async run(a) {
        const t = cleanTerm(str(a.term));
        const day = Object.keys((await json<TermIndex>(env, origin, "/data/index/terms.json", {}))[t] ?? {}).sort().pop();
        if (!day && !checks) throw new Error("The scan has not checked this term.");
        const [kept, tried] = await Promise.all([day ? json<Record<string, Brief>>(env, origin, `/data/runs/${day}/briefs.json`, {}) : null, fatesOf(env, origin)]);
        const now = kept?.[t] ? null : await judge(t), brief = kept?.[t] ?? now!.brief, fate = now ? now.fate : fateIn(tried, t);
        return { day: day ?? null, brief, earlier: fate ? { ...fate, says: fateSays(fate, tried?.store) } : null, prompt: prototypePrompt(brief) };
      } },
    { name: "get_week", description: `The last 7 days in one answer: terms that became GO or WATCH (day: when; verdict, score and reasons: from the latest scan that checked the term, on the day in read; scores: its score at each scan up to then), the terms whose leader gained most users, and the first openings${off.includes("feed") ? "" : " (get_alerts has the rest)"}.`,
      inputSchema: { type: "object", properties: {} }, async run() { const w = await json<Weekly | null>(env, origin, "/data/weekly.json", null); return w?.openings ? { ...w, openings: w.openings.slice(0, LIST.rows), openings_total: w.openings.length } : w; } },
    { name: "get_record", description: "The track record: every term the scan flagged GO or WATCH with its leader's users 7, 30 and 90 days later, and what entrants got by how late they launched.",
      inputSchema: { type: "object", properties: {} }, run: async () => ({ record: await json<unknown>(env, origin, "/data/record.json", null), payoff: await json<unknown>(env, origin, "/data/index/payoff.json", null) }) },
    { name: "get_alerts", description: `What changed in the last 30 days: terms that became GO or WATCH, and new openings, the newest first, ${LIST.rows} a page.`,
      inputSchema: { type: "object", properties: { page: nth } }, run: async (a) => alertsPage(await json<Alert[]>(env, origin, "/data/feed.json", []), only(a.page)) },
    ...(env.DB ? ([
      { name: "find_extension", description: "Extensions by name: the biggest ones with every given word in their name (id, name, users, rating, category, launch and update dates). Also takes an extension id or a store address.",
        inputSchema: { type: "object", properties: { query: { type: "string", description: "Words of a name, an id, or a store address" } }, required: ["query"] },
        run: (a: Record<string, unknown>) => searchItems(env.DB!, str(a.query), () => nameFiles(env, origin)) },
      { name: "get_store_activity", description: `The whole store's movements: extensions that joined the store's list (kind new), ones missing from it (kind gone), each over 1, 7 or 30 scan days, biggest first; or extensions whose latest user count is above the one before (kind rising), by users gained or by growth rate. ${LIST.rows} a page.`,
        inputSchema: { type: "object", properties: { kind: { type: "string", enum: ["new", "gone", "rising"] }, days: { type: "number", description: "1, 7 or 30 (new and gone)" }, sort: { type: "string", enum: ["gain", "rate"], description: "rising only" }, page: nth }, required: ["kind"] },
        run: (a: Record<string, unknown>) => board(env.DB!, str(a.kind), a.days === undefined ? "" : String(a.days), str(a.sort), { page: Number(a.page) || 0 }) },
      { name: "list_extensions", description: `Every extension the scan has read, as a list to sort and filter: ${LIST.rows} a page, the biggest first unless another order is given. Filters: name (words it holds), category (exact), and ranges written min..max with either end left out for users, rating, ratings, and for the days created, updated, read and gone, and iap (yes, no or unknown: whether the store page says it offers in-app purchases, which the developer declares, so no is not the same as free) (a day can be 2026, 2026-12 or 2026-12-05; gone is the day an extension went missing from the store). Example: {"filter": {"users": "1000..", "created": "2026-11..", "updated": "..2025"}}. The answer gives how many match and the counts by category.`,
        inputSchema: { type: "object", properties: {
          filter: { type: "object", description: "Column name to filter value", additionalProperties: { type: "string" } },
          order: { type: "string", enum: ["name", "users", "rating", "ratings", "category", "created", "updated", "read", "gone", "iap"] },
          dir: { type: "string", enum: ["asc", "desc"] }, page: nth } },
        run: (a: Record<string, unknown>) => allBoard(env.DB!, {
          order: str(a.order) || undefined, dir: a.dir === "asc" ? "asc" : a.dir === "desc" ? "desc" : undefined, page: Number(a.page) || 0,
          filter: Object.fromEntries(Object.entries((a.filter && typeof a.filter === "object" ? a.filter : {}) as Record<string, unknown>).map(([k, v]) => [k, String(v)])) }) },
      { name: "get_extension", description: "One extension by id: its listing facts, every user count the scan kept for it (a reading about weekly for extensions launched in the last 90 days, about monthly otherwise), the change over a week and a month, whether it left the store, the publisher's other extensions and totals, its rank by users in the store and its category, the first day the scan listed it as new, and the terms it came up under (as a new entrant, a leader or the leader of an opening). Once the scan has read its page since it began keeping them: version, size, languages, manifest version, permissions and sites, support and privacy links, the store's related extensions, and its version, permission and site changes and rating counts over time.",
        inputSchema: { type: "object", properties: { id: { type: "string", description: "The 32-letter extension id" } }, required: ["id"] },
        async run(a: Record<string, unknown>) {
          const page = await itemPage(env.DB!, str(a.id));
          if (!page) throw new Error("The scan has not read this extension.");
          return page;
        } },
      { name: "compare_extensions", description: `Up to ${COMPARE_MAX} extensions side by side: users now and over a week, a month and a year of readings, rating and ratings gained, launch and update days, permissions and sites, and whether the store page says it offers in-app purchases (iap: the developer declares it; false means not declared, not free; null means not read yet).`,
        inputSchema: { type: "object", properties: { ids: { type: "array", items: { type: "string" }, description: "The 32-letter extension ids" } }, required: ["ids"] },
        run: (a: Record<string, unknown>) => compare(env.DB!, (Array.isArray(a.ids) ? a.ids : [a.ids]).map(String).join(",")) },
    ] satisfies Tool[]) : []),
    ...(env.DB ? ([
      { name: "get_other_stores", description: `What another browser's store (Firefox for now) has under a term of the Chrome scan: how many extensions carry the term, the biggest one and its users, and whether the term is open there (Chrome's leader has users, the other store has nothing to speak of; set in the list says how many). Without a term: every term open in another store, the biggest Chrome leader first, ${LIST.rows} a page. With to: "chrome", the other way: extensions with users on Firefox that Chrome has nothing like, with the nearest Chrome extension; way "blocking" means it holds up requests, which on Chrome takes declarativeNetRequest rules. A lead, not a proof.`,
        inputSchema: { type: "object", properties: { term, to: { type: "string", enum: ["firefox", "chrome"], description: "Without a term: the store to port to (firefox when left out)" }, page: nth } },
        run: async (a: Record<string, unknown>) => { const { set } = await portSetOf(env); try { return a.to === "chrome" && !str(a.term) ? await portInsPage(await readPortIns(env.DB!, set.chrome), only(a.page), set.chrome) : str(a.term) ? { stores: await termStores(env.DB!, str(a.term), set.firefox) } : await portsPage(await ports(env.DB!, set.firefox), only(a.page), set.firefox); } catch (e) { if (missingTable(e)) return { stores: [], rows: [] }; throw e; } } },
    ] satisfies Tool[]) : []),
    { name: "check_term", description: "Judge any term now with the scan's rules: verdict, score, reasons and the biggest extensions that have the term in their name.",
      inputSchema: { type: "object", properties: { term }, required: ["term"] }, run: (a) => judge(str(a.term)) },
  ];
  // a tool of a stopped feature is not there
  return all.filter((t) => !off.includes(TOOL_OF[t.name]));
}

/** The other cron trigger of wrangler.jsonc, for what is sent at an hour that can be set. */
const HOURLY = "0 * * * *";

/** The Durable Object behind /api/live (wrangler.jsonc). */
export { Updates } from "./updates";

export default {
  fetch: async (asked: Request, given: Env, ctx: ExecutionContext): Promise<Response> => {
    const env = staged(given), req = unmarked(asked, env);
    if (env.UPDATES) ctx.waitUntil(announce(env));
    return mark(req, env, await counted(req, env, ctx, async (e) => orLostPage(req, e, await respond(req, e, ctx))));
  },
  /** The cron triggers (wrangler.jsonc). Once a day: is today's scan in the database (watch.ts), and did the site do well since yesterday (traffic.ts)? */
  async scheduled(event: ScheduledController, given: Env, ctx: ExecutionContext): Promise<void> {
    const env = staged(given);
    // each hour: the mail whose hour the administrator sets
    if (event.cron === HOURLY) {
      if (!env.ACCOUNTS) return;
      ctx.waitUntil(sendWeekly(env, (path, fallback) => json(env, HOME, path, fallback), event.scheduledTime));
      // and did many requests fail in the hour that just ended?
      ctx.waitUntil(hourAlarm(env.ACCOUNTS, event.scheduledTime).then((note) => note && send(env, note)));
      return;
    }
    ctx.waitUntil(watch(env));
    ctx.waitUntil(digest(env, (path, fallback) => json(env, HOME, path, fallback)));
    if (!env.ACCOUNTS) return;
    ctx.waitUntil(Promise.all([sweep(env.ACCOUNTS), sweepTraffic(env.ACCOUNTS), sweepVisitors(env.ACCOUNTS), sweepSeen(env.ACCOUNTS), sweepRequests(env), sweepMailings(env.ACCOUNTS), sweepWeekly(env.ACCOUNTS), sweepSponsors(env), sweepPro(env), sweepWins(env.ACCOUNTS), sweepTrials(env.ACCOUNTS)]));
    ctx.waitUntil(sponsorOverdue(env.ACCOUNTS).then((note) => note && send(env, note)));
    ctx.waitUntil(overdue(env.ACCOUNTS).then((note) => note && send(env, note)));
    ctx.waitUntil(monitor(env, "24h").then((m) => alarm(m)).then((note) => note && send(env, note)));
  },
} satisfies ExportedHandler<Env>;

/** The answer as it is, or for a person in a browser the page that says so in place of a bare "Not found" (lost.ts). */
async function orLostPage(req: Request, env: Env, res: Response): Promise<Response> {
  if (!wantsLostPage(req, res)) return res;
  const { origin, pathname } = new URL(req.url), page = await file(env, origin, lostFile(pathname)).catch(() => null);
  if (!page) return res;
  const headers = new Headers(res.headers);
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  headers.append("Vary", "Accept");
  return new Response(await dress(env, await page.text(), origin, await offNow(env)), { status: 404, headers });
}

/** Stopped requests by connection, since the last time one of them was looked up. */
const stoppedBy = new WeakMap<object, Map<string, { at: number; n: number }>>();
const LOOK_MS = 10_000;
/**
 * Counts a request the limit per minute stopped, when it says who sent it. Asking that takes the accounts database, which the limit is there to
 * spare: so once in ten seconds for a connection, and the ones between are added to whoever is found next.
 */
async function whoWasLimited(req: Request, url: URL, env: Env, now = Date.now()) {
  const need = needs(url.pathname);
  if (!env.ACCOUNTS || (need !== "login" && need !== "feed")) return;
  const seen = stoppedBy.get(env.ACCOUNTS) ?? new Map<string, { at: number; n: number }>(), key = network(visitor(req)), had = seen.get(key);
  if (had && now - had.at < LOOK_MS) { had.n++; return; }
  if (seen.size >= 1000) seen.clear();
  stoppedBy.set(env.ACCOUNTS, seen.set(key, { at: now, n: 0 }));
  const c = await identify(req, url, env, need);
  if (c) await countLimited(env, c, now, 1 + (had?.n ?? 0));
}

/** Who may ask, how often, and then the answer. */
async function respond(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const away = moved(req);
  if (away) return away;
  const closed = await stopped(req, env);
  if (closed) return closed;
  // On a copy with a password: the install manifest and the app icons say nothing about the data, and a browser
  // fetches them without the password when it installs the site as an app, so they are served before it is asked for.
  if (req.method === "GET" && OPEN_FILE.test(new URL(req.url).pathname)) {
    const { origin, pathname } = new URL(req.url);
    if (pathname !== "/robots.txt" || env.VIEW_PASSWORD) return asset(req, env);
    // a sitemap is named by its full address, which only the request knows
    const rules = await (await env.ASSETS.fetch(new Request(origin + pathname))).text();
    return new Response(`${rules.trimEnd()}\n\nSitemap: ${origin}/sitemap.xml\n`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  if (!authorized(req, env))
    return new Response("Password required", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="nichedawn"' } });
  const url = new URL(req.url);
  const over = await limited(req, url.pathname, env);
  if (over) {
    ctx.waitUntil(whoWasLimited(req, url, env).catch((e) => console.error("count:", e)));
    return over;
  }
  // what is stopped for everybody is there for nobody (switches.ts). The app's pages say so themselves, but for its first one
  const off = await offNow(env), as = useAt(req, url);
  if (!url.pathname.startsWith(`${APP}/`) && (stoppedPath(url.pathname, off) || (as && off.includes(as)))) return stoppedAnswer(req, url.pathname);
  if (url.pathname === APP && off.includes("today")) return Response.redirect(url.origin + APP + homeOf(off), 302);
  // who may read this (gate.ts), and how often a day (rules.ts). The account's own addresses are not subject to the rules
  const need = needs(url.pathname), data = need === "login" || need === "feed", now = Date.now();
  let caller: Caller | null = null, rules: Rules | null = null;
  if (need === "account" || need === "admin") {
    caller = await identify(req, url, env, need);
    if (!allowed(need, caller)) return refusal(need, url.pathname, url.origin, !!caller);
  } else if (data && loginMode(env) !== "off") {
    const k = await rulesOf(env, now);
    // nobody knows what is closed, or to whom: then it all is, for as long as the accounts database does not answer
    if (k.unread) return Response.json({ error: "This cannot be shown right now. Try again in a minute." }, { status: 503, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
    rules = k.rules;
    // while the rules are off anybody may read; who is logged in is only counted, so no trouble with an account may stop the answer
    caller = await identify(req, url, env, need).catch((e) => { if (rules!.on) throw e; console.error("identify:", e); return null; });
    if (rules.on) {
      const of = featuresOf(url.pathname), may = (f: Feature) => limitOf(rules!, f, caller) !== 0 || takesPro(rules!, f, caller);
      // a token that stopped working is told so, also where nobody needs one
      if (!caller && (givenToken(req, url, need) || !of.some(may) || (as && !may(as)))) return refusal(need, url.pathname, url.origin, false);
      if (caller && ((of.length && !of.some(may)) || (as && !may(as)))) return Response.json({ error: "This part of the site is closed at the moment." }, { status: 403, headers: { "Cache-Control": "no-store" } });
      // what is not counted by the use goes to somebody whose trial is over only when it goes to everybody, or while they have credits for its feature
      const over = !as && of.length && of.every((f) => limitOf(rules!, f, caller) === 0) ? of.find((f) => takesPro(rules!, f, caller)) : undefined;
      if (over) {
        const could = await overCredits(env, caller!, over, now);
        if (!could || could.left < could.cost) return withCookies(dayOver(rules, over, caller, now, could), caller!.cookies);
      }
    }
  }
  if (data && internal(url.pathname) && caller?.person.role !== "admin") return Response.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  // goes along with the count of the use, or by itself when there is none
  let counts: Counting[] = caller && data ? [counting(env.ACCOUNTS!, caller)] : [];

  /** Counts one use for whoever asks. Once the day's uses are used up it takes credits (credits.ts), up to the most of a day. ok false: neither is left. A count that cannot be written stops nobody. */
  const spend = async (feature: Feature): Promise<Spent> => {
    const free = { ok: true, undo: () => {}, unpay: () => {} };
    if (!rules) return free;
    const limit = limitOf(rules, feature, caller), use = await Use.of(req, env, caller, feature, now);
    const failed = (e: unknown) => { console.error("count:", e); return true; };
    const also = limit === 0 ? [] : counts;
    if (also.length) counts = [];
    if (limit === null) { const took = use.take(null, 1, also).catch(failed); ctx.waitUntil(took); return { ...free, undo: () => ctx.waitUntil(took.then(() => use.undo()).catch(failed)) }; }
    const undo = () => ctx.waitUntil(use.undo().catch(failed));
    if (await use.take(limit, 1, also).catch(failed)) return { ...free, undo };
    const most = capOf(rules, feature, caller), more = !!caller && (most === null || limit < most);
    if (more) {
      const db = env.ACCOUNTS!, cost = (await saleNow(env, now)).pack.costs[feature];
      if (cost) {
        const who = caller!.person.id, paid = await takeCredits(db, who, feature, cost, most, now);
        if (paid === "most") { ctx.waitUntil(countLimited(env, caller!, now).catch(failed)); return { ...free, ok: false, cap: most! }; }
        if (paid) {
          const { use: id, sure } = paid, all = () => ctx.waitUntil(takeBack(db, id, who, feature, now).catch(failed));
          // nobody knows whether they were taken: this one is free. What was sent may still arrive, so it is taken back in a moment
          if (!sure) { ctx.waitUntil(new Promise((r) => setTimeout(r, CREDITS.backMs[0])).then(() => takeBack(db, id, who, feature, now)).catch(failed)); return free; }
          let back: Promise<unknown> | null = null;
          return { ok: true, paid: true, undo: () => (back ? ctx.waitUntil(back.then(() => use.undoPaid()).catch(failed)) : all()), unpay: () => { if (!back) ctx.waitUntil((back = giveBack(db, id).catch(failed))); } };
        }
      }
    }
    if (caller) ctx.waitUntil(countLimited(env, caller, now).catch(failed));
    return { ...free, ok: false, credits: more ? await overCredits(env, caller!, feature, now) : null };
  };
  /** For a tool of the MCP server: the use, or an error the agent can read. */
  const tool = async (feature: Feature, name = "") => {
    if (rules && limitOf(rules, feature, caller) === 0 && !takesPro(rules, feature, caller)) throw new Error(caller ? "This is closed at the moment." : `This needs a personal token from ${url.origin}${APP}/account.`);
    const got = await spend(feature), c = got.credits;
    if (!got.ok) throw new Error((takesPro(rules!, feature, caller) && !got.cap ? endedText(caller) : overText(got.cap ?? limitOf(rules!, feature, caller)!)) + (c?.sold ? ` To go on now, buy credits at ${url.origin}${PRICING}: one more takes ${c.cost}${c.left ? `, and ${c.left} ${c.left === 1 ? "is" : "are"} left` : ""}.` : "") + (caller?.pro ? ` Not enough? Write to ${CONTACT} and say how many you need.` : ""));
    if (feature === "mcp") used(env, feature, name);
    return got;
  };

  /** The same for the extensions a tool of the MCP server hands out. AI apps ask from their own servers, so the connection says nothing about the person. */
  const read = async (n: number) => {
    const cap = rules && (await takeRows(req, env, rules, caller, n, true, now));
    if (cap !== null) throw new Error(rowsText(cap));
  };

  /**
   * What an answer takes of the rows or the terms of a day; what it gives is why it may not go out. On the lists that page, whoever has the
   * credits for one more goes on past the end of a day without Pro, to that of Pro. A page that was still one of the day's uses takes none of them: credits go
   * only once those uses are used up (spend).
   */
  const within = async (take: (paid: boolean) => Promise<RowsOver | null>): Promise<{ over: RowsOver; credits: OverCredits | null } | null> => {
    const over = await take(!!spent?.paid);
    if (!over) return null;
    if (!spent || spent.paid || !caller || asPro(caller) || !feature || !PAGED.has(feature)) return { over, credits: null };
    const credits = await overCredits(env, caller, feature, now);
    if (!credits || credits.left < credits.cost) return { over, credits };
    const still = await take(true);
    return still && { over: still, credits: null };
  };

  // a robot is held to the limits like anybody, but its reading is not somebody using the site
  const feature = data ? as : null, seen = featureOf(req, url), spent = feature && (rules?.on || seen) ? await spend(feature) : null;
  if (counts.length) ctx.waitUntil(counts[0]!.all().catch((e: unknown) => console.error("count:", e)));
  counts = [];
  // a file opened from a link has no page to say it on: back to the page of the files, which does
  if (spent && !spent.ok && feature === "download") return withCookies(new Response(null, { status: 303, headers: { Location: `${APP}/export?over=1`, "Cache-Control": "no-store" } }), caller?.cookies ?? []);
  if (spent && !spent.ok) return withCookies(spent.cap ? capOver(rules!, feature!, caller, spent.cap, now) : dayOver(rules!, feature!, caller, now, spent.credits ?? null, await trialSaid(env, rules!.on)), caller?.cookies ?? []);
  /** Null: these terms may go out. For a tool of the MCP server the connection is not the person's own. */
  let could: OverCredits | null = null;
  const terms: ShowTerms = async (list, shared) => {
    const got = rules && (await within((paid) => takeTerms(req, env, rules!, caller, list, shared, now, paid))), cap = got?.over;
    if (!cap) return null;
    could = got.credits;
    if (caller) ctx.waitUntil(countLimited(env, caller, now).catch((e) => console.error("count:", e)));
    return cap;
  };
  const answered = await answer(req, url, env, ctx, caller, off, tool, read, terms, spent);
  if (!(answered instanceof Response)) {
    spent?.undo();
    return withCookies(rowsOver(rules!, feature ?? "terms", caller, answered, now, could, await trialSaid(env, rules!.on)), caller?.cookies ?? []);
  }
  let res = answered;
  if (data && givesRows(url.pathname) && res.ok) {
    const n = Math.max(1, Number(res.headers.get(ROWS_HEADER))), cap = rules && (await within((paid) => takeRows(req, env, rules!, caller, n, need === "feed", now, paid)));
    if (cap) {
      spent?.undo();
      if (caller) ctx.waitUntil(countLimited(env, caller, now).catch((e) => console.error("count:", e)));
      return withCookies(rowsOver(rules!, feature ?? "lists", caller, cap.over, now, cap.credits, await trialSaid(env, rules!.on)), caller?.cookies ?? []);
    }
    res = new Response(res.body, res);
    res.headers.delete(ROWS_HEADER);
  }
  if (!res.ok && res.status !== 304) spent?.undo();
  else if (seen) used(env, seen);
  return withCookies(res, caller?.cookies ?? []);
}

/** What an address of a stopped feature says: that it is, to a program; to a person who opened it, that nothing is there. */
function stoppedAnswer(req: Request, path: string): Response {
  if (req.headers.get("Sec-Fetch-Mode") === "navigate" || !/^\/(api|data|mcp|feed\.xml|follow\.xml)(\/|$)/.test(path)) return nothing();
  return Response.json({ error: "This part of the site is closed at the moment.", stopped: true }, { status: 403, headers: { "Cache-Control": "no-store" } });
}

/** A page or text the build wrote, as it is now: with the prices while Pro is sold, the way to sponsor while that is open, without what is stopped, and with the site's own address. */
const dress = async (env: Env, text: string, origin: string, off: Feature[]) => {
  const [selling, sponsoring, reread] = await Promise.all([isSelling(env), isSponsoring(env), rereadSetOf(env)]);
  return withoutLinks(bySwitch(withSponsoring(withSelling(withReread(text, reread.set), selling), sponsoring), off), off, ORIGIN).replaceAll(ORIGIN, origin);
};

/** The listing check (listing.ts). The term comes in the body and is not kept; a draft stays in the browser (draft.ts). */
async function listing(req: Request, url: URL, env: Env): Promise<Response> {
  const none = { "Cache-Control": "no-store" };
  if (req.method !== "POST") return Response.json({ error: "Use POST." }, { status: 405, headers: none });
  const b: unknown = await req.json().catch(() => null);
  try {
    return Response.json(await checkListing(env.DB, b && typeof b === "object" ? (b as Record<string, unknown>) : {}, storeReader(env, url.origin), (await listSetOf(env)).set), { headers: none });
  } catch (e) {
    if (e instanceof ListingError) return Response.json({ error: e.message }, { status: e.status, headers: none });
    throw e;
  }
}

/** The name check (naming.ts). What was typed comes in the body and is not kept. */
async function naming(req: Request, url: URL, env: Env): Promise<Response> {
  const none = { "Cache-Control": "no-store" };
  if (req.method !== "POST") return Response.json({ error: "Use POST." }, { status: 405, headers: none });
  const b: unknown = await req.json().catch(() => null);
  const [{ day, full }, { set }] = await Promise.all([json<{ day: string; full?: number }>(env, url.origin, "/data/names/index.json", { day: "" }), nameSetOf(env)]);
  const chrome = Array.from({ length: full ?? 0 }, (_, k) => async () => (await file(env, url.origin, `/data/names/full-${k}.txt`))?.text() ?? null);
  try {
    const r = await checkName(b && typeof b === "object" ? (b as Record<string, unknown>) : {}, { day, chrome, db: env.DB }, set);
    return Response.json(r, { headers: { ...none, [ROWS_HEADER]: String(r.rows.length) } });
  } catch (e) {
    if (e instanceof NamingError) return Response.json({ error: e.message }, { status: e.status, headers: none });
    throw e;
  }
}

/** Counts the terms of an answer; what it gives is why they may not go out. */
type ShowTerms = (terms: string[], shared: boolean) => Promise<RowsOver | null>;
/** Counts one use of a feature by an MCP call, or says why not. */
type Spend = (feature: Feature, tool?: string) => Promise<Spent>;
/** One use. paid: it took credits. undo: there was no answer, so it does not count and its credits come back. unpay: only the credits do. credits: when it is not ok, what they could do. cap: it is not ok because this many are the most of a day, credits or not. */
interface Spent { ok: boolean; cap?: number; paid?: true; undo: () => void; unpay: () => void; credits?: OverCredits | null }

/** The plain page that says the same as a page of the app, if there is one: the address search engines should keep. */
function publicTwin(path: string): string | null {
  if (path === `${APP}/record`) return RECORD_PAGE;
  const m = path.match(new RegExp(`^${APP}/method(/[\\w-]+)?$`));
  return m && MANUAL + (m[1] ?? "");
}

/** The page every address of the app begins with, its rail without what is stopped. A browser that has this very one is told so. */
async function shell(req: Request, url: URL, env: Env, off: Feature[]): Promise<Response> {
  const r = await env.ASSETS.fetch(new Request(req.url, { method: "GET" })), headers = new Headers(r.headers), was = headers.get("ETag");
  const tag = was && `W/"${was.replace(/^W\/|"/g, "")}-${off.join("-") || "all"}"`;
  if (tag) headers.set("ETag", tag);
  if (tag && r.ok && req.headers.get("If-None-Match") === tag) return new Response(null, { status: 304, headers });
  headers.delete("Content-Length");
  return new Response(bySwitch(await r.text(), off), { status: r.status, headers });
}

/** The app shell. It holds no words until its script has run, and the same nothing at every address: search engines are led to the plain page, or told to leave it. */
async function appShell(req: Request, url: URL, env: Env, off: Feature[]): Promise<Response> {
  // no page there: the same shell, which draws the page that says so. Asked for afresh, or a browser that has it would be told 304
  if (!isAppPage(url.pathname)) return new Response(await (await shell(new Request(url.origin + APP), url, env, off)).text(), { status: 404, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
  const res = await shell(req, url, env, off), twin = publicTwin(url.pathname.replace(/\/$/, ""));
  if (twin) res.headers.set("Link", `<${url.origin + twin}>; rel="canonical"`);
  else res.headers.set("X-Robots-Tag", "noindex");
  return res;
}

/** The answer to a request that was let in. */
async function answer(req: Request, url: URL, env: Env, ctx: ExecutionContext, caller: Caller | null, off: Feature[], spend: Spend, read: (rows: number) => Promise<void>, terms: ShowTerms, spent: Spent | null): Promise<Response | RowsOver> {
  if (url.pathname === "/api/health") return health(env, async () => Object.keys(await json<Record<string, unknown>>(env, url.origin, "/data/index/days.json", {})).sort().pop());
  if (url.pathname === "/status") return Response.redirect(STATUS_PAGE, 302);
  if (url.pathname === "/api/live") return live(req, url, env);
  if (url.pathname === "/api/me") return me(req, url, env);
  if (url.pathname.startsWith("/api/auth/")) return authApi(req, url, env);
  if (url.pathname === "/api/request" || url.pathname === "/api/request/confirm") return requestApi(req, url, env, (p) => ctx.waitUntil(p));
  if (url.pathname === "/api/wins") return Response.json(await winsPage(env), { headers: { "Cache-Control": "no-store" } });
  if (url.pathname === "/api/sponsor" || url.pathname.startsWith("/api/sponsor/")) return sponsorApi(req, url, env, caller, (p) => ctx.waitUntil(p));
  if (url.pathname === "/api/stripe") return stripeHook(req, env, (p) => ctx.waitUntil(p));
  if (url.pathname === "/api/mail-off") return mailOff(req, url, env);
  if (caller && (url.pathname === "/api/account" || url.pathname.startsWith("/api/account/"))) return accountApi(req, url, env, caller, (p) => ctx.waitUntil(p));
  if (caller && url.pathname.startsWith("/api/admin/")) return adminApi(req, url, env, caller, (path, fallback) => json(env, url.origin, path, fallback));
  if (url.pathname === "/api/check") {
    try {
      const r = await check(url.searchParams.get("term") ?? "", env, url.origin, ctx);
      return Response.json({ ...worth(r, spent), few: await fewOfBrief(env, url.origin, r.brief) });
    } catch (e) {
      if (e instanceof CheckError) return Response.json({ error: e.message }, { status: 400 });
      throw e;
    }
  }
  if (url.pathname === "/api/items" || url.pathname === "/api/item" || url.pathname === "/api/item/here" || url.pathname === "/api/compare" || url.pathname === "/api/board" || url.pathname === "/api/stores" || url.pathname === "/api/firefox" || url.pathname === "/api/follow") return items(req, url, env, ctx);
  if (LIST_ANSWERS.has(url.pathname)) return listAnswer(url, env, ctx, terms, caller?.person.role === "admin");
  if (TERM_ANSWERS.has(url.pathname)) return termAnswer(url, env, terms);
  if (url.pathname === "/api/mine") return caller ? Response.json(await minePage(env, caller), { headers: { "Cache-Control": "no-store" } }) : Response.json({ error: "Log in first." }, { status: 401 });
  if (url.pathname === "/api/mine/alike") return caller ? Response.json(await alikePage(env, caller, await mostOf(env, Date.now()), (path, fallback) => json(env, url.origin, path, fallback)), { headers: { "Cache-Control": "no-store" } }) : Response.json({ error: "Log in first." }, { status: 401 });
  if (url.pathname === "/api/listing") return listing(req, url, env);
  if (url.pathname === "/api/listing/set") return Response.json((await listSetOf(env)).set, { headers: { "Cache-Control": "no-store" } });
  if (url.pathname === "/api/name") return naming(req, url, env);
  if (url.pathname === "/follow.xml") return followFeed(req, url, env, ctx);
  if (url.pathname.startsWith("/icon/")) return icon(req, url, env, ctx);
  if (url.pathname === "/mcp") return handleMcp(req, tools(env, url.origin, off, ctx).map((t) => ({ ...t, run: async (a) => {
    // a call that fails costs nothing: neither itself nor the check inside it
    const uses: Spent[] = [], count: Spend = async (f, name) => { const u = await spend(f, name); uses.push(u); return u; };
    try {
      await count("mcp", t.name);
      const out = await tools(env, url.origin, off, ctx, count).find((x) => x.name === t.name)!.run(a);
      if (ROW_TOOLS.has(t.name)) await read(Math.max(1, rowsIn(out)));
      const over = TERM_TOOLS.has(t.name) ? await terms([String(a.term).trim().toLowerCase()], true) : t.name === "get_other_stores" && !a.term && a.to !== "chrome" ? await terms((out as PortsAnswer).rows.map((x) => x.term), true) : null;
      if (over) throw new Error(rowsText(over));
      return out;
    } catch (e) {
      for (const u of uses) u.undo();
      throw e;
    }
  } })));
  if (url.pathname === "/agent.md")
    return new Response(agentMarkdown(url.origin, tools(env, url.origin, off, ctx), (await mcpNeedsToken(env)) ? TOKEN : "", off), { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
  if (url.pathname === "/feed.xml")
    return new Response(atom(await json<Alert[]>(env, url.origin, "/data/feed.json", []), url.origin), { headers: { "Content-Type": "application/atom+xml; charset=utf-8" } });
  // the addresses for search engines, written by the build (scripts/build.ts) with a stand-in for the site's own address
  if (url.pathname === "/sitemap.xml") {
    const map = await file(env, url.origin, "/data/sitemap.xml");
    if (!map) return new Response("Not found", { status: 404 });
    return new Response(sitemapWithout(withSelling(await map.text(), await isSelling(env)), off, ORIGIN).replaceAll(ORIGIN, url.origin), { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "max-age=3600" } });
  }
  // one day of the scan, all of it on one page: its extensions and terms count like those of the lists
  if (isDay(url.pathname)) {
    const day = await json<DayData | null>(env, url.origin, url.pathname, null);
    if (!day) return new Response("Not found", { status: 404 });
    return (await terms((day.verdicts ?? []).map((v) => v.term), false)) ?? Response.json(day, { headers: { "Cache-Control": "private, max-age=3600", [ROWS_HEADER]: String(rowsIn(day)) } });
  }
  // a missing data file is a 404, not the app shell
  if (url.pathname.startsWith("/data/")) return (await file(env, url.origin, url.pathname)) ?? new Response("Not found", { status: 404 });
  // the landing page, and the Chinese one: plain HTML the build wrote (src/landing.ts)
  if (url.pathname === "/" || url.pathname === "/zh") {
    const zh = url.pathname === "/zh", [page, offer] = await Promise.all([env.ASSETS.fetch(new Request(url.origin + (zh ? "/landing-zh" : "/landing"))), openOffer(env)]);
    const rules = offer && (await rulesOf(env)).rules;
    const text = landingPrices(await dress(env, await page.text(), url.origin, off), zh ? "zh" : "en", offer, rules, rules ? await trialSaid(env, rules.on) : undefined, await hiddenFor(env));
    return new Response(text, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=0, must-revalidate" } });
  }
  // the blog, the manual, the track record, the weekly and the yearly report, the terms and the privacy policy: pages and a feed the build wrote, with a stand-in for the site's own address in them
  const moved = movedReport(url.pathname);
  if (moved) return Response.redirect(url.origin + moved + url.search, 301);
  if (/^\/(blog|manual|record|report)\//.test(url.pathname) && url.pathname.endsWith("/")) return Response.redirect(url.origin + url.pathname.replace(/\/+$/, "") + url.search, 301);
  const plain = (url.pathname.startsWith("/legal/") ? legalFile(url.pathname, await soldNow(env)) : null) ?? manualFile(url.pathname) ?? recordFile(url.pathname) ?? weeklyFile(url.pathname) ?? yearFile(url.pathname);
  const post = plain ? { file: plain, type: "text/html; charset=utf-8" } : url.pathname === "/llms.txt" ? { file: "/llms.txt", type: "text/plain; charset=utf-8" } : blogFile(url.pathname);
  if (post) {
    const page = await file(env, url.origin, post.file);
    if (!page) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    let text = await page.text();
    if (url.pathname.startsWith("/legal/")) text = await withDays(env, text);
    // the build wrote the manual with everything running: its words are made again from the Markdown when something is not
    const doc = off.length ? manualSource(url.pathname) : null, md = doc && (await file(env, url.origin, doc.file));
    if (md) {
      const words = bySwitch(await md.text(), off);
      if (!frontMatter(words).meta.title) return nothing();
      text = manualAgain(text, doc.lang, words);
    }
    return new Response(await dress(env, text, url.origin, off), { headers: { "Content-Type": post.type, "Cache-Control": "public, max-age=0, must-revalidate" } });
  }
  const prices = pricingLang(url.pathname);
  if (prices) {
    // before it is sold only an administrator sees the page, so nobody may keep a copy of it
    const c = await identify(req, url, env, "open").catch(() => null), offer = (await offerFor(env, c)) ?? (await openOffer(env)), frame = offer && (await file(env, url.origin, pricingFile(prices)));
    if (!offer || !frame) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
    const { rules } = await rulesOf(env);
    const body = pricingPage(await dress(env, await frame.text(), url.origin, off), prices, offer, rules, url.searchParams.get("pay"), await trialSaid(env, rules.on), await hiddenFor(env));
    return withCookies(new Response(body, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-cache", ...(offer.once?.open || offer.sub?.open ? {} : { "X-Robots-Tag": "noindex" }) } }), c?.cookies ?? []);
  }
  if (SUMMARY_PAGE.test(url.pathname) && !stoppedPath(url.pathname, off)) return summaryPage(req, url, env, ctx, off);
  // the app lives under /app: every address there is the app shell, which draws the page in the browser
  if (url.pathname === APP || url.pathname.startsWith(APP + "/")) return appShell(req, url, env, off);
  // the extension's panel as a page (scripts/build.ts), shown in a frame by the landing page. The asset store keeps
  // an HTML file under its name without ".html" and answers the full name with a redirect, which would land on nothing
  if (url.pathname === PANEL_PAGE) return env.ASSETS.fetch(new Request(url.origin + PANEL_PAGE.replace(/\.html$/, ""), { headers: req.headers }));
  // the guide as the app and an agent read it
  if (/^\/docs\/\w+\/[\w-]+\.(md|json)$/.test(url.pathname)) {
    const doc = await asset(new Request(req.url), env);
    if (!doc.ok) return doc;
    const all = withReread(await doc.text(), (await rereadSetOf(env)).set);
    if (!off.length) return new Response(bySwitch(all, off), doc);
    const text = bySwitch(all, off), list = url.pathname.endsWith(".json");
    // a page whose title is gone was about nothing else
    if (!list && !frontMatter(text).meta.title) return nothing();
    return new Response(list ? JSON.stringify((JSON.parse(text) as DocEntry[]).filter((d) => d.title)) : text, { headers: { "Content-Type": doc.headers.get("Content-Type") ?? "text/plain; charset=utf-8", "Cache-Control": "public, max-age=0, must-revalidate" } });
  }
  // a file (app.js, an icon) is itself; any other address is nothing, not the app shell
  if (/\.[a-z0-9]+$/i.test(url.pathname)) return asset(req, env);
  return nothing();
}
