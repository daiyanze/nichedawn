/**
 * Tracked links: for an extension on somebody's list (mine.ts) one address for each place they post it in, /go/<code>. It leads to the
 * extension's page in the store, and nowhere else: only the extension's id is kept, never an address. The person sees how many
 * clicks each got, on which day and from which country. Whether somebody then installed it only the store knows.
 *
 * What counts: a person opening the link in a browser. Programs and link previews are left out as far as they can be told (isPerson),
 * and the same browser on the same link counts once in LINKS.onceMinutes. Nothing about who clicked is stored.
 */
import type { Caller } from "./account";
import type { AccountsDb, AuthEnv } from "./auth";
import { LINKS } from "./config";
import { idIn, missingTable, type Db, type Reading } from "./items";
import { visitor } from "./limit";
import { ListingError } from "./listing";
import { markedStore, TRACKED } from "./linkplaces";
import type { LinksPage, MyLink } from "./me";
import { holdsOf, isOff, limitOf, rulesOf, unlimited } from "./rules";
import { sha256 } from "./tokens";

const DAY = 86400_000;
const all = async <T>(db: Db | AccountsDb, sql: string, ...v: unknown[]) => (await (db as Db).prepare(sql).bind(...v).all<T>()).results;
const dayAt = (ms: number) => new Date(ms).toISOString().slice(0, 10);

// without letters and digits that look alike: 31 of them, so 8 make 850 billion
const LETTERS = "23456789abcdefghjkmnpqrstuvwxyz", CODE = /^\/go\/([2-9a-hjkmnp-z]{8})$/;
function newCode(): string {
  let s = "";
  // 248 = 8 × 31: a byte above that would make the first letters likelier
  while (s.length < 8) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && s.length < 8) s += LETTERS[b % 31];
  return s;
}

/** What calls itself a program, and what fetches a link to show a preview of it. Cubot makes phones. */
const PROGRAM = /(?<!cu)bot\b|crawl|spider|slurp|preview|facebookexternalhit|facebookcatalog|whatsapp|embedly|quora link|pinterest\/|vkshare|w3c_|headless|phantomjs|lighthouse|curl|wget|python|httpx|aiohttp|go-http|okhttp|axios|node-fetch|undici|libwww|java\/|ruby|scrapy|monitor|scanner/i;

/** Whether a request looks like a person opening the link in a browser. A program that takes care to look like one gets through. */
export function isPerson(req: Request): boolean {
  const h = (name: string) => req.headers.get(name) ?? "", agent = h("User-Agent");
  if (req.method !== "GET" || !agent.startsWith("Mozilla/") || PROGRAM.test(agent)) return false;
  // fetched ahead, in case somebody clicks
  if (/prefetch|prerender|preview/i.test(`${h("Sec-Purpose")} ${h("Purpose")} ${h("X-Purpose")} ${h("X-Moz")}`)) return false;
  const mode = h("Sec-Fetch-Mode");
  if (mode) return mode === "navigate";
  // Chrome and what is built on it have said so since 2020: one that does not is a program under a borrowed name. Safari before 16.4 never did
  return !/\b(Chrome|Chromium)\//.test(agent);
}

/** GET /go/<code>: on to the store. Null: there is no such link. While the feature is stopped the links go on leading there, since they are out in the world, and nothing is counted. */
export async function go(req: Request, url: URL, env: AuthEnv, later: (p: Promise<unknown>) => void, now = Date.now()): Promise<Response | null> {
  const code = CODE.exec(url.pathname)?.[1];
  if (!code || !env.ACCOUNTS || (req.method !== "GET" && req.method !== "HEAD")) return null;
  const [l] = await all<{ user_id: string | null; item: string; place: string }>(env.ACCOUNTS,
    "SELECT l.user_id, l.item, l.place FROM links l LEFT JOIN user u ON u.id = l.user_id WHERE l.code = ? AND coalesce(u.banned, 0) = 0", code).catch((e) => { if (missingTable(e)) return []; throw e; });
  if (!l) return null;
  if (l.user_id && isPerson(req)) later(click(req, url, env, code, now).catch((e) => console.error("link:", e)));
  // no-store: a click the browser answered by itself would not be counted
  return new Response(null, { status: 302, headers: { Location: markedStore(l.item, l.place), "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
}

async function click(req: Request, url: URL, env: AuthEnv, code: string, now: number) {
  if (isOff((await rulesOf(env, now)).rules, "links")) return;
  // kept in the cache of this Cloudflare location for some minutes and in no database
  const who = await sha256(`${env.AUTH_SECRET}:${code}:${visitor(req)}:${req.headers.get("User-Agent")}`), key = new Request(`${url.origin}/_internal/go/${who}`);
  if (await caches.default.match(key)) return;
  await caches.default.put(key, new Response("1", { headers: { "Cache-Control": `max-age=${LINKS.onceMinutes * 60}` } }));
  const said = (req as { cf?: { country?: unknown } }).cf?.country ?? req.headers.get("CF-IPCountry"), country = typeof said === "string" && /^[A-Z][A-Z0-9]$/.test(said) && said !== "XX" ? said : "";
  // the account may have been deleted in between
  await all(env.ACCOUNTS!, "INSERT INTO link_clicks (code, day, country, n) SELECT code, ?, ?, 1 FROM links WHERE code = ? AND user_id IS NOT NULL ON CONFLICT (code, day, country) DO UPDATE SET n = n + 1", dayAt(now), country, code);
}

/** The extension as it stands on this person's list, or why there are no links for it. */
async function onList(env: AuthEnv, c: Caller, given: unknown, now: number): Promise<{ id: string; name: string }> {
  const id = idIn(typeof given === "string" ? given : ""), { rules } = await rulesOf(env, now), { member, pro } = holdsOf(rules);
  if (limitOf(rules, "links", c) === 0) throw new ListingError(403, "This part of the site is closed at the moment.");
  const list = await all<{ item: string; name: string }>(env.ACCOUNTS!, "SELECT item, name FROM mine WHERE user_id = ? ORDER BY at, item", c.person.id), at = list.findIndex((x) => x.item === id);
  if (at < 0) throw new ListingError(404, "This extension is not on your list. Add it to My extensions first.");
  if (at >= (c.pro || unlimited(c) ? pro : member)) throw new ListingError(403, "This extension is past what a free account holds.");
  return { id: list[at].item, name: list[at].name };
}

/** Makes a link for every place that has none yet. */
export async function makeLinks(env: AuthEnv, c: Caller, item: unknown, now = Date.now()): Promise<void> {
  const { id } = await onList(env, c, item, now), db = env.ACCOUNTS!;
  // extensions can go off the list and others come on: their links stay, so there is an end to them
  const [{ n }] = await all<{ n: number }>(db, "SELECT count(DISTINCT item) AS n FROM links WHERE user_id = ? AND item <> ?", c.person.id, id);
  if (n >= LINKS.items) throw new ListingError(409, `Links can be made for ${LINKS.items} extensions at most.`);
  await db.batch(TRACKED.map((p) => db.prepare("INSERT INTO links (code, user_id, item, place, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (user_id, item, place) DO NOTHING").bind(newCode(), c.person.id, id, p.id, now)) as unknown as D1PreparedStatement[]);
}

/** All of a person's links, for the launch helper: it finds the extension itself, so what is typed there is not sent. */
export const myLinks = (db: AccountsDb, user: string) => all<MyLink>(db, "SELECT item, place, code FROM links WHERE user_id = ?", user);

/** GET /api/links?item=&days=: the links of one extension and what they got, by day and by country, and its users in the same days. */
export async function linksPage(env: AuthEnv & { DB?: Db }, c: Caller, p: URLSearchParams, now = Date.now()): Promise<LinksPage> {
  const { id, name } = await onList(env, c, p.get("item"), now), db = env.ACCOUNTS!;
  const days = LINKS.ranges.find((d) => d === Number(p.get("days"))) ?? LINKS.ranges[1], from = dayAt(now - (days - 1) * DAY), to = dayAt(now);
  const OF = "FROM link_clicks c JOIN links l ON l.code = c.code WHERE l.user_id = ? AND l.item = ? AND c.day >= ?", of = [c.person.id, id, from];
  const [links, byDay, countries, users] = await Promise.all([
    all<{ place: string; code: string }>(db, "SELECT place, code FROM links WHERE user_id = ? AND item = ?", c.person.id, id),
    all<{ day: string; place: string; n: number }>(db, `SELECT c.day, l.place, sum(c.n) AS n ${OF} GROUP BY c.day, l.place ORDER BY c.day`, ...of),
    all<{ country: string; place: string; n: number }>(db, `SELECT c.country, l.place, sum(c.n) AS n ${OF} GROUP BY c.country, l.place`, ...of),
    env.DB ? all<Reading>(env.DB, "SELECT day, users FROM users WHERE id = ? AND users IS NOT NULL AND day >= ? ORDER BY day", id, from).catch((e) => { console.error("links:", e); return []; }) : [],
  ]);
  return { id, name, days, from, to, links, byDay, countries, users };
}

/** The clicks of the last 30 days for each extension with links, for the cards on My extensions. */
export async function clicksOf(db: AccountsDb, user: string, now = Date.now()): Promise<Map<string, number>> {
  const rows = await all<{ item: string; n: number }>(db, "SELECT l.item, coalesce(sum(c.n), 0) AS n FROM links l LEFT JOIN link_clicks c ON c.code = l.code AND c.day >= ? WHERE l.user_id = ? GROUP BY l.item", dayAt(now - 29 * DAY), user);
  return new Map(rows.map((r) => [r.item, r.n]));
}

/** With the account go the counts and whose the links were. The links themselves still lead to the store. */
export async function forgetLinks(db: AccountsDb, user: string) {
  await all(db, "DELETE FROM link_clicks WHERE code IN (SELECT code FROM links WHERE user_id = ?)", user);
  await all(db, "UPDATE links SET user_id = NULL WHERE user_id = ?", user);
}
