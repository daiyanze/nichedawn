/**
 * Sponsors: a place on the site for 30 days, sold by ourselves. Somebody with a login asks for one at /app/sponsor/apply, an
 * administrator answers at /app/admin/sponsors, they pay with the link in our mail, and from its first day to its last the
 * site shows it by itself. places.ts has the rules both sides share, sponsormail.ts the mails.
 *
 * A place holds one sponsor at a time: it is taken from the moment somebody asks for it until we say no, they do not pay in
 * time, or the days are over. The check that it is free is part of the statement that takes it, so two people cannot both.
 *
 * One place is in the README on GitHub. That page holds one picture and one link for good, both from here (github.svg and
 * github), so that a sponsor there comes and goes by the dates like on the site.
 *
 * Until the administrator opens it (SponsorPrices.on) nobody else sees any of this: the addresses answer like unknown ones.
 */
import { identify, sameSite, type Caller } from "./account";
import { loginMode, type AccountsDb, type AuthEnv } from "./auth";
import { APP, LIMITS, SPONSOR } from "./config";
import { HOME } from "./home";
import { esc, sendMail } from "./mail";
import type { AdminSponsorDone, AdminSponsors, AdminSponsorship, MySponsorships, SponsorForm, SponsorLink, SponsorPlace, SponsorPlan, SponsorPrices, Sponsorship, SponsorsNow, SponsorState, SponsorStep, SponsorTaken, SponsorWords, Tongue } from "./me";
import { addDays, answerBy, between, cleanLine, cleanLink, dayOf, dayWords, firstFree, isDay, isFree, isPlace, lastDay, letters, pictureType, PLACES, PLANS, priceOf, wrongWords } from "./places";
import { sponsorMail, type SponsorNews } from "./sponsormail";
import { random } from "./tokens";
import { visits, type VisitsEnv } from "./visits";
import { send, type Note, type WatchEnv } from "./watch";

export interface SponsorEnv extends AuthEnv, WatchEnv, VisitsEnv {}
export class SponsorError extends Error { constructor(public status: number, message: string) { super(message); } }

const PAGE = `${HOME}${APP}/admin/sponsors`, DAY = 86400_000, HOUR = 3600_000;
const all = async <T>(db: AccountsDb, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;
const json = (body: object, status = 200, cookies: string[] = []) => { const r = Response.json(body, { status, headers: { "Cache-Control": "no-store" } }); for (const c of cookies) r.headers.append("Set-Cookie", c); return r; };
const unknown = () => json({ error: "Not found." }, 404);
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** States in which a place is kept for somebody. */
const HELD = "('open', 'ask', 'approved', 'paid')";
const has = (places: SponsorPlace[]) => places.map((p) => `instr(',' || s.places || ',', ',${p},') > 0`).join(" OR ");
/** True in SQL while no other sponsorship is in the way. Takes the id to leave out, the last day and the first. */
const FREE = (places: SponsorPlace[]) => `NOT EXISTS (SELECT 1 FROM sponsorships s WHERE s.state IN ${HELD} AND s.id <> ? AND s.start <= ? AND s.ends >= ? AND (${has(places)}))`;

// ---------------------------------------------------------------- the settings

export async function pricesOf(db: AccountsDb): Promise<SponsorPrices> {
  const [r] = await all<{ value: string }>(db, "SELECT value FROM settings WHERE key = 'sponsors'");
  if (!r) return SPONSOR.first;
  // a place that is newer than what was saved has the price it starts with
  const saved = JSON.parse(r.value) as SponsorPrices;
  return { ...SPONSOR.first, ...saved, places: { ...SPONSOR.first.places, ...saved.places } };
}

const openKept = new WeakMap<AccountsDb, { hides: SponsorPlan[] | null; read: number }>();
/** The plans that hide sponsors, for the pages that say so, or null while sponsors are not open and nothing is to be said. Every public page asks, so it is kept for a few seconds, and a database that does not answer takes no page down: the last answer stands. */
export async function hiddenFor(env: AuthEnv, now = Date.now()): Promise<SponsorPlan[] | null> {
  if (loginMode(env) === "off") return null;
  const db = env.ACCOUNTS!, had = openKept.get(db);
  if (had && now - had.read < LIMITS.cacheMs) return had.hides;
  try {
    const { on, hides } = await pricesOf(db), said = on ? hides : null;
    openKept.set(db, { hides: said, read: now });
    return said;
  } catch (e) {
    console.error("sponsors:", e);
    return had?.hides ?? null;
  }
}
/** Whether everybody can ask for a place, for the links in the footers. */
export const isSponsoring = async (env: AuthEnv, now = Date.now()) => (await hiddenFor(env, now)) !== null;

/** Prices as they came from the page, or what is wrong with them. Who sees no sponsors is saved on its own (readHides). */
export function readPrices(v: unknown): Omit<SponsorPrices, "hides"> | string {
  const r = (v && typeof v === "object" ? v : {}) as { on?: unknown; places?: Record<string, { price?: unknown; open?: unknown }>; all?: { price?: unknown; open?: unknown }; mail?: unknown };
  const price = (x: unknown): x is number => Number.isInteger(x) && (x as number) > 0 && (x as number) <= SPONSOR.most, one = (x?: { price?: unknown; open?: unknown }) => !!x && price(x.price) && typeof x.open === "boolean";
  if (typeof r.on !== "boolean") return "These settings are not complete.";
  if (!PLACES.every((p) => one(r.places?.[p])) || !one(r.all) || !price(r.mail)) return "Give each price in whole dollars.";
  const pick = (x: { price?: unknown; open?: unknown }) => ({ price: x.price as number, open: x.open as boolean });
  return { on: r.on, places: Object.fromEntries(PLACES.map((p) => [p, pick(r.places![p])])) as SponsorPrices["places"], all: pick(r.all!), mail: r.mail };
}

export const readHides = (v: unknown): SponsorPlan[] | null => (Array.isArray(v) && v.every((p) => PLANS.includes(p)) ? PLANS.filter((p) => v.includes(p)) : null);

const isAdmin = (c: Caller | null) => c?.person.role === "admin";
/** Whether somebody sees no sponsors. Whoever has more than one length of Pro sees none when one of them hides them. */
export const seesNone = (c: Caller | null, hides: SponsorPlan[]) => !!c && (c.pro ? c.plans ?? [] : [c.trial ? "trial" as const : "free" as const]).some((p) => hides.includes(p));

// ---------------------------------------------------------------- reading them

type Row = Omit<Sponsorship, "places" | "next" | "counts" | "log" | "zh"> & { places: string; next: string | null; line_zh: string; user_id: string | null; email: string; lang: Tongue };
const COLS = "id, at, user_id, email, lang, places, start, ends, price, name, line, line_zh, url, logo, note, next, state, since, due, pay, receipt, said, refund";
const LOGO = "/api/sponsor/logo/";
const words = (r: Pick<Row, "name" | "line" | "line_zh" | "url" | "logo">): SponsorWords => ({ name: r.name, line: r.line, zh: r.line_zh, url: r.url, logo: LOGO + r.logo });
const nextOf = (r: Row): SponsorWords | null => { const n = r.next ? (JSON.parse(r.next) as SponsorWords) : null; return n && { ...n, logo: LOGO + n.logo }; };
const placesOf = (r: Row) => r.places.split(",").filter(isPlace);

async function whole(db: AccountsDb, rows: Row[]): Promise<Sponsorship[]> {
  if (!rows.length) return [];
  const marks = rows.map(() => "?").join(", "), ids = rows.map((r) => r.id);
  const [counts, log] = await Promise.all([
    all<Sponsorship["counts"][number] & { sponsor: string }>(db, `SELECT sponsor, day, place, views, clicks FROM sponsor_counts WHERE sponsor IN (${marks}) ORDER BY day`, ...ids),
    all<Sponsorship["log"][number] & { sponsor: string }>(db, `SELECT sponsor, at, what FROM sponsor_log WHERE sponsor IN (${marks}) ORDER BY at DESC, rowid DESC`, ...ids),
  ]);
  return rows.map((r) => ({
    ...words(r), id: r.id, at: r.at, places: placesOf(r), start: r.start, ends: r.ends, price: r.price, note: r.note, state: r.state, since: r.since, next: nextOf(r), due: r.due, pay: r.pay, receipt: r.receipt, said: r.said, refund: r.refund,
    counts: counts.filter((c) => c.sponsor === r.id).map(({ day, place, views, clicks }) => ({ day, place, views, clicks })),
    log: log.filter((l) => l.sponsor === r.id).map(({ at, what }) => ({ at, what })),
  }));
}

/** Everything that is somebody's: what they asked for, and what we wrote down by hand for their address. */
const OWN = "(user_id = ? OR (user_id IS NULL AND email = ?))";
const own = (c: Caller) => [c.person.id, c.person.email.toLowerCase()];

const takenFrom = async (db: AccountsDb, today: string, but = ""): Promise<SponsorTaken[]> =>
  (await all<{ places: string; start: string; ends: string }>(db, `SELECT places, start, ends FROM sponsorships WHERE state IN ${HELD} AND ends >= ? AND id <> ? ORDER BY start`, today, but))
    .flatMap((r) => r.places.split(",").filter(isPlace).map((place) => ({ place, start: r.start, ends: r.ends })));

let seen: { at: number; n: number | null } | null = null;
/** Visits to the site in the last 30 days, asked for once an hour. */
async function visitsNow(env: SponsorEnv, now: number): Promise<number | null> {
  if (!env.ANALYTICS_TOKEN) return null;
  if (!seen || now - seen.at > HOUR) { const v = await visits(env, "30d", {}, now); seen = { at: now, n: v.state === "ok" ? v.visits : null }; }
  return seen.n;
}

// ---------------------------------------------------------------- /api/sponsor

/** Somebody who only looks: who they are matters for one thing, and trouble with it must not break the page. */
const looker = (req: Request, url: URL, env: SponsorEnv) => identify(req, url, env, "open").catch((e) => { console.error("identify:", e); return null; });
const ROBOT = /bot\b|crawl|spider|slurp/i;

export async function sponsorApi(req: Request, url: URL, env: SponsorEnv, caller: Caller | null, later: (p: Promise<unknown>) => void, now = Date.now()): Promise<Response> {
  if (loginMode(env) === "off") return unknown();
  const db = env.ACCOUNTS!, what = url.pathname.slice("/api/sponsor".length).replace(/^\//, ""), today = dayOf(now);
  const c = caller ?? (await looker(req, url, env)), prices = await pricesOf(db), inside = prices.on || isAdmin(c);
  if (req.method === "GET") {
    if (what === "") return json(await shownNow(db, inside && !seesNone(c, prices.hides), today), 200, c?.cookies);
    if (what.startsWith("logo/")) return picture(db, what.slice(5), c);
    if (what === "github.svg" || what === "github") {
      const r = prices.on ? await githubNow(db, today) : null;
      // what is seen there cannot be counted, only what is followed
      if (r && what === "github" && !ROBOT.test(req.headers.get("User-Agent") ?? "")) later(tick(db, { id: r.id, place: "github", what: "click" }, today).catch((e) => console.error("sponsor count:", e)));
      return what === "github" ? new Response(null, { status: 302, headers: { Location: r?.url ?? `${HOME}${APP}/sponsor`, "Cache-Control": "no-store" } }) : githubPicture(db, r);
    }
    if (what === "form") {
      if (!inside) return unknown();
      const [taken, n] = await Promise.all([takenFrom(db, today), visitsNow(env, now)]);
      return json({ prices, today, first: addDays(today, SPONSOR.leadDays), last: addDays(today, SPONSOR.aheadDays), taken, visits: n, trial: !prices.on } satisfies SponsorForm, 200, c?.cookies);
    }
    if (what === "mine" && caller) { const m = await mine(db, caller, today); return inside || m.list.length ? json(m, 200, caller.cookies) : unknown(); }
    return unknown();
  }
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  if (!sameSite(req, url)) return json({ error: "Not from this site." }, 403);
  const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  if (what === "seen") {
    if (inside && !seesNone(c, prices.hides) && !ROBOT.test(req.headers.get("User-Agent") ?? "")) later(tick(db, b, today).catch((e) => console.error("sponsor count:", e)));
    return new Response(null, { status: 204 });
  }
  if (!caller) return unknown();
  try {
    if (!inside && !(await mine(db, caller, today)).list.length) return unknown();
    await change(env, caller, what, b, prices, inside, later, now);
    return json(await mine(db, caller, today), 200, caller.cookies);
  } catch (e) {
    if (e instanceof SponsorError) return json({ error: e.message }, e.status);
    throw e;
  }
}

const LIVE = "state = 'paid' AND start <= ? AND ends >= ?";

async function shownNow(db: AccountsDb, inside: boolean, today: string): Promise<SponsorsNow> {
  if (!inside) return { shown: {} };
  const rows = await all<Row>(db, `SELECT ${COLS} FROM sponsorships WHERE ${LIVE}`, today, today), shown: SponsorsNow["shown"] = {};
  for (const r of rows) for (const p of placesOf(r)) shown[p] = { id: r.id, ...words(r) };
  return { shown };
}

/** Who stands on the GitHub page today. The same for everybody: GitHub does not say who is looking. */
const githubNow = async (db: AccountsDb, today: string) => (await all<Row>(db, `SELECT ${COLS} FROM sponsorships WHERE ${LIVE}`, today, today)).find((r) => placesOf(r).includes("github")) ?? null;

/** The sponsor as one picture for the README, or a dot nobody sees. It brings its own ground, because a picture there cannot tell which theme the reader has. */
async function githubPicture(db: AccountsDb, r: Row | null): Promise<Response> {
  const [l] = r ? await all<{ type: string; body: string }>(db, "SELECT type, body FROM sponsor_logos WHERE id = ?", r.logo) : [];
  const svg = !r ? `<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>`
    : `<svg xmlns="http://www.w3.org/2000/svg" width="560" height="68" viewBox="0 0 560 68" role="img" aria-label="${esc(`Sponsor: ${r.name}. ${r.line}`)}">`
      + `<style>.g{fill:#fff;stroke:#d9d9d6}.a{fill:#111}.b{fill:#5f5f5b}text{font-family:-apple-system,"Segoe UI",Helvetica,Arial,sans-serif}@media(prefers-color-scheme:dark){.g{fill:#161616;stroke:#3a3a38}.a{fill:#f2f2f0}.b{fill:#a5a5a0}}</style>`
      + `<rect class="g" x=".5" y=".5" width="559" height="67" rx="10"/>${l ? `<image x="14" y="14" width="40" height="40" href="data:${l.type};base64,${l.body}"/>` : ""}`
      + `<text class="a" x="68" y="30" font-size="15" font-weight="600">${esc(r.name)}</text><text class="b" x="68" y="50" font-size="13">${esc(r.line)}</text><text class="b" x="546" y="29" font-size="12" text-anchor="end">Sponsor</text></svg>`;
  // GitHub keeps pictures as long as we let it: asked for again each time, one that is over is gone at once
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml; charset=utf-8", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'", "Cache-Control": "no-cache" } });
}

/** Counts a view or a click, for a sponsorship that is up in that place today. */
async function tick(db: AccountsDb, b: Record<string, unknown>, today: string) {
  if (!isPlace(b.place) || (b.what !== "view" && b.what !== "click")) return;
  const click = b.what === "click" ? 1 : 0;
  await all(db, `INSERT INTO sponsor_counts (sponsor, day, place, views, clicks) SELECT id, ?, ?, ?, ? FROM sponsorships s WHERE id = ? AND ${LIVE} AND (${has([b.place])})
    ON CONFLICT (sponsor, day, place) DO UPDATE SET views = views + excluded.views, clicks = clicks + excluded.clicks`, today, b.place, 1 - click, click, str(b.id), today, today);
}

/** A logo. One of a paid sponsorship is for everybody; before that only the sponsor and an administrator get it, so that nobody can keep pictures here. */
async function picture(db: AccountsDb, id: string, c: Caller | null): Promise<Response> {
  const [l] = /^[0-9a-f]{64}$/.test(id) ? await all<{ type: string; body: string; paid: number; own: number }>(db, `SELECT l.type, l.body,
    EXISTS (SELECT 1 FROM sponsorships WHERE logo = l.id AND state = 'paid') AS paid,
    EXISTS (SELECT 1 FROM sponsorships WHERE (logo = l.id OR json_extract(next, '$.logo') = l.id) AND ${OWN}) AS own FROM sponsor_logos l WHERE l.id = ?`, ...(c ? own(c) : ["", ""]), id) : [];
  if (!l || !(l.paid || l.own || isAdmin(c))) return unknown();
  return new Response(Uint8Array.from(atob(l.body), (x) => x.charCodeAt(0)), { headers: {
    "Content-Type": l.type, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'", "Cache-Control": l.paid ? "public, max-age=86400" : "private, max-age=3600",
  } });
}

async function mine(db: AccountsDb, c: Caller, today: string): Promise<MySponsorships> {
  const [rows, wish] = await Promise.all([
    all<Row>(db, `SELECT ${COLS} FROM sponsorships WHERE ${OWN} ORDER BY CASE WHEN state IN ${HELD} AND ends >= ? THEN 0 ELSE 1 END, at DESC, id LIMIT 50`, ...own(c), today),
    all(db, "SELECT 1 FROM sponsor_wishes WHERE user_id = ?", c.person.id),
  ]);
  return { today, list: await whole(db, rows), wish: !!wish.length };
}

// ---------------------------------------------------------------- what a sponsor does

/** Keeps a logo and gives its id. It comes as a data: address, or as the address of one that is already theirs. */
async function keepLogo(db: AccountsDb, v: unknown, who: { own: string[] } | "admin", now: number): Promise<string> {
  const s = typeof v === "string" ? v : "", had = s.startsWith(LOGO) ? s.slice(LOGO.length) : "";
  if (had) {
    const [l] = who === "admin" ? await all(db, "SELECT 1 FROM sponsor_logos WHERE id = ?", had) : await all(db, `SELECT 1 FROM sponsorships WHERE (logo = ? OR json_extract(next, '$.logo') = ?) AND ${OWN}`, had, had, ...who.own);
    if (l) return had;
  }
  const body = /^data:image\/[a-z]+;base64,([A-Za-z0-9+/]+=*)$/.exec(s)?.[1];
  if (!body) throw new SponsorError(400, "Add a logo.");
  if (body.length > (SPONSOR.logoBytes * 4) / 3 + 4) throw new SponsorError(400, "The logo is too big.");
  let bytes: Uint8Array<ArrayBuffer>;
  try { bytes = Uint8Array.from(atob(body), (x) => x.charCodeAt(0)); } catch { throw new SponsorError(400, "The logo cannot be read."); }
  // what it is comes from its first bytes, not from what the sender called it
  const type = pictureType(bytes);
  if (!type) throw new SponsorError(400, "The logo has to be a PNG, JPG or WebP picture.");
  const id = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((x) => x.toString(16).padStart(2, "0")).join("");
  await all(db, "INSERT INTO sponsor_logos (id, type, body, at) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING", id, type, body, now);
  return id;
}
/** Pictures nobody uses any more. One that was just sent may still be on its way into a sponsorship. */
const dropLogos = (db: AccountsDb, before: number) => all(db, "DELETE FROM sponsor_logos WHERE at < ? AND id NOT IN (SELECT logo FROM sponsorships) AND id NOT IN (SELECT json_extract(next, '$.logo') FROM sponsorships WHERE next IS NOT NULL)", before);

/** The words of a form, checked. The logo is its id. */
async function readWords(db: AccountsDb, b: Record<string, unknown>, who: { own: string[] } | "admin", now: number): Promise<SponsorWords> {
  const w = { name: cleanLine(b.name), line: cleanLine(b.line), zh: cleanLine(b.zh), url: str(b.url) }, [wrong] = Object.values(wrongWords(w));
  if (wrong) throw new SponsorError(400, wrong);
  return { ...w, url: cleanLink(w.url)!, logo: await keepLogo(db, b.logo, who, now) };
}

function readPlaces(v: unknown, prices: SponsorPrices | null): SponsorPlace[] {
  const list = Array.isArray(v) ? PLACES.filter((p) => v.includes(p)) : [];
  if (!list.length) throw new SponsorError(400, "Choose a place.");
  if (prices && !list.every((p) => prices.places[p].open)) throw new SponsorError(409, "That place is not for sale at the moment.");
  return list;
}

const noteIt = (db: AccountsDb, id: string, what: SponsorStep, now: number) => all(db, "INSERT INTO sponsor_log (sponsor, at, what) VALUES (?, ?, ?)", id, now, what);
const taken = (day: string, lang: Tongue, today: string) => new SponsorError(409, lang === "zh" ? `这几天已经有人订了，${dayWords(day, lang, today)}起有空。` : `Those days are taken. The place is free from ${dayWords(day, lang, today)} on.`);

/** Takes the places for somebody, unless somebody else has them in those days. */
async function book(db: AccountsDb, x: { user: string | null; email: string; lang: Tongue; places: SponsorPlace[]; start: string; ends: string; price: number; words: SponsorWords; note: string }, today: string, now: number): Promise<string> {
  const id = random(16), w = x.words;
  const got = await all(db, `INSERT INTO sponsorships (id, at, user_id, email, lang, places, start, ends, price, name, line, line_zh, url, logo, note, state, since)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ? WHERE ${FREE(x.places)} RETURNING id`,
    id, now, x.user, x.email, x.lang, x.places.join(","), x.start, x.ends, x.price, w.name, w.line, w.zh, w.url, w.logo, x.note, now, id, x.ends, x.start);
  if (!got.length) throw taken(firstFree(await takenFrom(db, today), x.places, x.start), x.lang, today);
  return id;
}

async function change(env: SponsorEnv, c: Caller, what: string, b: Record<string, unknown>, prices: SponsorPrices, inside: boolean, later: (p: Promise<unknown>) => void, now: number) {
  const db = env.ACCOUNTS!, today = dayOf(now), lang: Tongue = b.lang === "zh" ? "zh" : "en", who = { own: own(c) };
  const tell = (title: string, text: string) => later(send(env, { title, text, action: { label: "Open the sponsors", href: PAGE } }).catch((e) => console.error("sponsor note:", e)));
  // whoever is up now may go on without a gap, however late they ask
  const follows = new Set(what === "apply" || what === "edit" ? (await all<{ ends: string }>(db, `SELECT ends FROM sponsorships WHERE state = 'paid' AND ends >= ? AND ${OWN}`, today, ...who.own)).map((x) => addDays(x.ends, 1)) : []);
  const days = (places: SponsorPlace[]) => {
    const start = b.start, first = addDays(today, SPONSOR.leadDays);
    if (!isDay(start) || (start < first && !follows.has(start)) || start > addDays(today, SPONSOR.aheadDays)) throw new SponsorError(400, lang === "zh" ? `开始日期要在 ${dayWords(first, lang, today)}以后。` : `Choose a first day from ${dayWords(first, lang, today)} on.`);
    return { places, start, ends: lastDay(start), price: priceOf(prices, places) };
  };
  if (what === "wish") {
    if (b.on === true) await all(db, "INSERT INTO sponsor_wishes (user_id, at) VALUES (?, ?) ON CONFLICT (user_id) DO NOTHING", c.person.id, now);
    else await all(db, "DELETE FROM sponsor_wishes WHERE user_id = ?", c.person.id);
    return;
  }
  if (what === "apply") {
    if (!inside) throw new SponsorError(404, "Not found.");
    const [n] = await all<{ n: number }>(db, "SELECT count(*) AS n FROM sponsorships WHERE user_id = ? AND state IN ('open', 'ask', 'approved')", c.person.id);
    if (n.n >= SPONSOR.perPerson) throw new SponsorError(429, "You have asked for several already. Finish or cancel one of them first.");
    const when = days(readPlaces(b.places, prices)), note = str(b.note).slice(0, SPONSOR.note), w = await readWords(db, b, who, now);
    const id = await book(db, { user: c.person.id, email: c.person.email.toLowerCase(), lang, ...when, words: w, note }, today, now);
    await noteIt(db, id, "asked", now);
    later(mailIt(env, id, "asked", now));
    tell("Somebody wants to sponsor", `${w.name}: ${w.line || w.zh} ($${when.price}).`);
    return;
  }
  const [r] = await all<Row>(db, `SELECT ${COLS} FROM sponsorships WHERE id = ? AND ${OWN}`, str(b.id), ...own(c));
  if (!r) throw new SponsorError(404, "Not found.");
  const late = () => new SponsorError(409, "This has changed in the meantime. Open the page again.");
  /** Moves it on, unless somebody was faster. */
  const move = async (from: SponsorState[], set: string, ...v: unknown[]) => {
    if (!(await all(db, `UPDATE sponsorships SET ${set} WHERE id = ? AND state IN (${from.map((s) => `'${s}'`).join(", ")}) RETURNING id`, ...v, r.id)).length) throw late();
  };
  switch (what) {
    case "edit": {
      // before we have said yes everything can be changed, the days too
      if (r.state !== "open" && r.state !== "ask") throw late();
      const when = days(readPlaces(b.places, prices)), w = await readWords(db, b, who, now);
      const got = await all(db, `UPDATE sponsorships SET places = ?, start = ?, ends = ?, price = ?, name = ?, line = ?, line_zh = ?, url = ?, logo = ?, note = ?, lang = ?, state = 'open', since = CASE WHEN state = 'open' THEN since ELSE ? END, said = NULL
        WHERE id = ? AND state IN ('open', 'ask') AND ${FREE(when.places)} RETURNING id`, when.places.join(","), when.start, when.ends, when.price, w.name, w.line, w.zh, w.url, w.logo, str(b.note).slice(0, SPONSOR.note), lang, now, r.id, r.id, when.ends, when.start);
      if (!got.length) throw taken(firstFree(await takenFrom(db, today, r.id), when.places, when.start), lang, today);
      await noteIt(db, r.id, "edited", now);
      if (r.state === "ask") tell("A sponsor has made the change", `${w.name}: ${w.line || w.zh}.`);
      return;
    }
    case "words": {
      // once it is approved or up, new words wait for a yes and the old ones stay
      const w = await readWords(db, b, who, now);
      if (r.ends < today) throw late();
      await move(["approved", "paid"], "next = ?", JSON.stringify(w));
      await noteIt(db, r.id, "words-sent", now);
      tell("A sponsor has new words", `${w.name}: ${w.line || w.zh}.`);
      return;
    }
    case "cancel":
      await move(["open", "ask", "approved"], "state = 'cancelled', since = ?, next = NULL", now);
      return void (await noteIt(db, r.id, "cancelled", now));
    case "refund": {
      if (today > addDays(r.start, SPONSOR.refundDays - 1)) throw new SponsorError(409, lang === "zh" ? `上线 ${SPONSOR.refundDays} 天内可以退款，现在已经过了。请写信给我们。` : `The price can be asked back for ${SPONSOR.refundDays} days. That is over: please write to us.`);
      await move(["paid"], "state = 'stopped', since = ?, next = NULL, refund = 'asked'", now);
      await noteIt(db, r.id, "refund-asked", now);
      tell("A sponsor wants the money back", `${r.name}, $${r.price}. It is off the site already. Send the money back in Stripe, then mark it.`);
      return;
    }
  }
  throw new SponsorError(404, "Not found.");
}

/** Writes to the sponsor. Returns why it did not go out, or null. */
async function mailIt(env: SponsorEnv, id: string, what: SponsorNews, now: number): Promise<string | null> {
  const [r] = await all<Row>(env.ACCOUNTS!, `SELECT ${COLS} FROM sponsorships WHERE id = ?`, id);
  if (!r) return "gone";
  const today = dayOf(now), by = dayWords(dayOf(answerBy(r.since)), r.lang, today);
  const m = sponsorMail(r.lang, what, { name: r.name, line: r.line, zh: r.line_zh, places: placesOf(r), start: r.start, ends: r.ends, price: r.price, said: r.said, pay: r.pay, due: r.due, by, today });
  const error = env.EMAIL ? await sendMail(env.EMAIL, [r.email], m) : "no mail binding";
  if (error) console.error("sponsor mail not sent:", what, error);
  return error;
}

// ---------------------------------------------------------------- the admin page

/** What waits for an administrator: an application, new words, money to send back. */
const WAITS = "(state = 'open' OR refund = 'asked' OR (next IS NOT NULL AND state IN ('approved', 'paid') AND ends >= ?))";
export const countSponsors = async (db: AccountsDb, now: number) => (await all<{ n: number }>(db, `SELECT count(*) AS n FROM sponsorships WHERE ${WAITS}`, dayOf(now)))[0].n;

export async function listSponsors(db: AccountsDb, now: number): Promise<AdminSponsors> {
  const today = dayOf(now);
  const [prices, rows, [w]] = await Promise.all([
    pricesOf(db),
    all<Row>(db, `SELECT ${COLS} FROM sponsorships ORDER BY CASE WHEN ${WAITS} THEN 0 WHEN state IN ${HELD} AND ends >= ? THEN 1 ELSE 2 END, CASE WHEN state = 'open' THEN since END, start DESC, id LIMIT 80`, today, today),
    all<{ n: number }>(db, "SELECT count(*) AS n FROM sponsor_wishes"),
  ]);
  const list = (await whole(db, rows)).map((s, i): AdminSponsorship => ({ ...s, email: rows[i].email, lang: rows[i].lang, account: !!rows[i].user_id }));
  return { now, today, prices, list, wishes: w.n };
}

/** Opens the sponsor's link the way a visitor would, and says where it ends. */
export async function checkLink(db: AccountsDb, id: string): Promise<SponsorLink> {
  const [r] = await all<{ url: string; next: string | null }>(db, "SELECT url, next FROM sponsorships WHERE id = ?", id);
  if (!r) throw new SponsorError(404, "No such sponsorship.");
  let at = r.next ? (JSON.parse(r.next) as SponsorWords).url : r.url, status = 0;
  try {
    for (let hops = 0; hops < 6; hops++) {
      const a = await fetch(at, { redirect: "manual", signal: AbortSignal.timeout(8000), headers: { "User-Agent": "Mozilla/5.0 (compatible; Nichedawn)" } }), to = a.headers.get("Location");
      status = a.status;
      void a.body?.cancel();
      const next = status >= 300 && status < 400 && to ? cleanLink(new URL(to, at).href) : null;
      if (!next) break;
      at = next;
    }
  } catch { status = 0; }
  return { opens: status >= 200 && status < 300, status, host: new URL(at).hostname };
}

/** A link to pay or a receipt: any https address, as Stripe gives it. */
const payLink = (v: unknown, need: boolean): string | null => {
  const s = str(v), ok = cleanLink(s);
  if (s ? !ok : need) throw new SponsorError(400, "Paste the payment link: a full address that starts with https://");
  return ok;
};

export async function handleSponsor(env: SponsorEnv, what: string, b: Record<string, unknown>, admin: string, now: number): Promise<AdminSponsorDone> {
  const db = env.ACCOUNTS!, today = dayOf(now), reply = str(b.reply);
  if (reply.length > SPONSOR.note) throw new SponsorError(400, "That is too long.");
  const log = (did: string, target: string) => all(db, "INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, ?, ?)", now, admin, `sponsor-${did}`, target);
  const save = async (p: SponsorPrices) => {
    await all(db, "INSERT INTO settings (key, value, at) VALUES ('sponsors', ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at", JSON.stringify(p), now);
    openKept.set(db, { hides: p.on ? p.hides : null, read: now });
  };
  if (what === "prices") {
    const r = readPrices(b);
    if (typeof r === "string") throw new SponsorError(400, r);
    await save({ ...r, hides: (await pricesOf(db)).hides });
    await log("prices", r.on ? "on" : "off");
    return { page: await listSponsors(db, now), id: "", error: null };
  }
  if (what === "plans") {
    const hides = readHides(b.hides);
    if (!hides) throw new SponsorError(400, "These settings are not complete.");
    await save({ ...(await pricesOf(db)), hides });
    await log("plans", hides.join(" ") || "none");
    return { page: await listSponsors(db, now), id: "", error: null };
  }
  if (what === "add") {
    // for somebody who wrote to us: the same thing, asked for by hand and answered at once
    const email = str(b.email).toLowerCase(), start = b.start, price = b.price, lang: Tongue = b.lang === "zh" ? "zh" : "en";
    if (!/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/.test(email)) throw new SponsorError(400, "That is not an e-mail address.");
    if (!isDay(start) || start < today) throw new SponsorError(400, "Choose a first day that is not over.");
    if (!Number.isInteger(price) || (price as number) < 0 || (price as number) > SPONSOR.most) throw new SponsorError(400, "Give each price in whole dollars.");
    const places = readPlaces(b.places, null), w = await readWords(db, b, "admin", now), [u] = await all<{ id: string }>(db, "SELECT id FROM user WHERE lower(email) = ?", email);
    const id = await book(db, { user: u?.id ?? null, email, lang, places, start, ends: lastDay(start), price: price as number, words: w, note: "" }, today, now);
    await noteIt(db, id, "asked", now);
    await log("add", id);
    return { page: await listSponsors(db, now), id, error: null };
  }
  const id = str(b.id), [r] = await all<Row>(db, `SELECT ${COLS} FROM sponsorships WHERE id = ?`, id);
  if (!r) throw new SponsorError(404, "No such sponsorship.");
  const late = () => new SponsorError(409, "Somebody was faster: open the page again.");
  const move = async (from: SponsorState[], set: string, v: unknown[], more = "", w: unknown[] = []) => {
    if (!(await all(db, `UPDATE sponsorships SET ${set} WHERE id = ? AND state IN (${from.map((s) => `'${s}'`).join(", ")})${more} RETURNING id`, ...v, id, ...w)).length) throw late();
  };
  const reason = () => { if (!reply) throw new SponsorError(400, "Write what they should know."); return reply; };
  /** The two lines as they will be shown: the sponsor's, or as they stand on the page, where we have written the one they left out. */
  const lines = (w: { line: string; zh: string }) => {
    const [line, zh] = [b.line === undefined ? w.line : cleanLine(b.line), b.zh === undefined ? w.zh : cleanLine(b.zh)];
    if ([line, zh].some((x) => letters(x) > SPONSOR.line)) throw new SponsorError(400, `At most ${SPONSOR.line} letters.`);
    if (!line) throw new SponsorError(400, "Write the English line first.");
    return [line, zh];
  };
  let step: SponsorStep, news: SponsorNews | null;
  switch (what) {
    case "approve":
      await move(["open"], "state = 'approved', since = ?, due = ?, pay = ?, line = ?, line_zh = ?, said = ?", [now, now + SPONSOR.payDays * DAY, payLink(b.pay, r.price > 0), ...lines({ line: r.line, zh: r.line_zh }), reply || null]);
      [step, news] = ["approved", "approved"];
      break;
    case "ask":
      await move(["open"], "state = 'ask', since = ?, said = ?", [now, reason()]);
      [step, news] = ["change-asked", "change-asked"];
      break;
    case "decline":
      await move(["open", "ask", "approved"], "state = 'declined', since = ?, next = NULL, said = ?", [now, reason()]);
      [step, news] = ["declined", "declined"];
      break;
    case "paid": {
      // paid after its first day had come: it still gets all its days
      const start = r.start < today ? today : r.start, ends = lastDay(start), places = placesOf(r);
      if (!isFree(await takenFrom(db, today, id), places, start)) throw new SponsorError(409, "The place is taken in those days. Take the other one down, or give this one back.");
      await move(["approved", "lapsed"], "state = 'paid', since = ?, start = ?, ends = ?, due = NULL, receipt = ?, said = NULL, told = ?", [now, start, ends, payLink(b.receipt, false), start === today ? "live" : null], ` AND ${FREE(places)}`, [id, ends, start]);
      [step, news] = ["paid", start === today ? "live" : "paid"];
      break;
    }
    case "longer": {
      const n = b.n, places = placesOf(r);
      if (!Number.isInteger(n) || (n as number) < 1 || (n as number) > SPONSOR.days) throw new SponsorError(400, `Give a whole number from 1 to ${SPONSOR.days}.`);
      const ends = addDays(r.ends < today ? addDays(today, -1) : r.ends, n as number);
      const busy = (await takenFrom(db, today, id)).find((t) => places.includes(t.place) && t.start <= ends && t.ends > r.ends);
      if (busy) throw new SponsorError(409, "The place is taken in those days. Take the other one down, or give this one back.");
      await move(["paid"], "ends = ?, said = ?, told = CASE WHEN told = 'ending' THEN 'live' ELSE told END", [ends, reply || null], ` AND ${FREE(places)}`, [id, ends, addDays(r.ends, 1)]);
      [step, news] = ["longer", "longer"];
      break;
    }
    case "words-ok": {
      if (!r.next) throw late();
      const w = JSON.parse(r.next) as SponsorWords;
      await move(["approved", "paid"], "name = ?, line = ?, line_zh = ?, url = ?, logo = ?, next = NULL, said = ?", [w.name, ...lines(w), w.url, w.logo, reply || null], " AND next = ?", [r.next]);
      [step, news] = ["words-ok", r.state === "paid" ? "words-ok" : null];
      break;
    }
    case "words-no":
      await move(["approved", "paid"], "next = NULL, said = ?", [reason()], " AND next IS NOT NULL");
      [step, news] = ["words-no", "words-no"];
      break;
    case "stop":
      await move(["paid"], "state = 'stopped', since = ?, next = NULL, said = ?, refund = ?", [now, reason(), b.refund === true ? "asked" : null]);
      [step, news] = ["stopped", "stopped"];
      break;
    case "refunded":
      await move(["stopped"], "refund = 'done'", [], " AND refund = 'asked'");
      [step, news] = ["refunded", "refunded"];
      break;
    default:
      throw new SponsorError(404, "Not found.");
  }
  await noteIt(db, id, step, now);
  await log(what, id);
  const error = news && (await mailIt(env, id, news, now));
  return { page: await listSponsors(db, now), id, error };
}

// ---------------------------------------------------------------- once a day

/** Goes up, runs out, is given back: whatever the calendar does. The places themselves follow the days without this. */
export async function sweepSponsors(env: SponsorEnv, now = Date.now()) {
  const db = env.ACCOUNTS!, today = dayOf(now);
  // each is marked before its mail goes out, so that a run that is repeated writes to nobody twice
  const step = async (news: SponsorNews, set: string, v: unknown[], where: string, w: unknown[], log?: SponsorStep) => {
    for (const { id } of await all<{ id: string }>(db, `UPDATE sponsorships SET ${set} WHERE ${where} RETURNING id`, ...v, ...w)) {
      if (log) await noteIt(db, id, log, now);
      await mailIt(env, id, news, now);
    }
  };
  await step("lapsed", "state = 'lapsed', since = ?, next = NULL", [now], "(state = 'approved' AND due < ?) OR (state = 'ask' AND since < ?)", [now, now - SPONSOR.askDays * DAY], "lapsed");
  await step("ending", "told = 'ending'", [], "state = 'paid' AND told IS NOT 'ending' AND start < ? AND ends BETWEEN ? AND ?", [today, today, addDays(today, SPONSOR.remindDays)]);
  await step("live", "told = 'live'", [], `${LIVE} AND told IS NULL`, [today, today]);
  const old = "(state IN ('declined', 'lapsed', 'cancelled') AND since < ?) OR (state IN ('paid', 'stopped') AND ends < ? AND refund IS NOT 'asked')", v = [now - SPONSOR.keepDays * DAY, addDays(today, -SPONSOR.keepPaidDays)];
  await dropSponsors(db, old, v);
  await dropLogos(db, now - DAY);
}

async function dropSponsors(db: AccountsDb, where: string, v: unknown[]) {
  for (const t of ["sponsor_counts", "sponsor_log"]) await all(db, `DELETE FROM ${t} WHERE sponsor IN (SELECT id FROM sponsorships WHERE ${where})`, ...v);
  await all(db, `DELETE FROM sponsorships WHERE ${where}`, ...v);
}

/** Everything about somebody who deletes their account; what is up comes down with it. */
export async function forgetSponsor(db: AccountsDb, u: { id: string; email: string }) {
  await dropSponsors(db, OWN, [u.id, u.email.toLowerCase()]);
  await all(db, "DELETE FROM sponsor_wishes WHERE user_id = ?", u.id);
  await dropLogos(db, Date.now() + DAY);
}

/** What to say when an application is about to wait longer than promised; null when none is. */
export async function sponsorOverdue(db: AccountsDb, now = Date.now()): Promise<Note | null> {
  const rows = await all<{ name: string; since: number }>(db, "SELECT name, since FROM sponsorships WHERE state = 'open' ORDER BY since"), due = rows.filter((r) => answerBy(r.since) < now + DAY);
  if (!due.length) return null;
  return { title: `${due.length} ${due.length === 1 ? "sponsor waits" : "sponsors wait"} for an answer`, text: `${due[0].name} asked ${between(dayOf(due[0].since), dayOf(now))} days ago. The page promises an answer within ${SPONSOR.answerDays} working days.`, action: { label: "Open the sponsors", href: PAGE } };
}
