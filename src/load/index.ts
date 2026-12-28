/**
 * The site as the load test asks it (scripts/load.ts; docs/operations.md, "Load test"): the same code, in a Worker of its own (load.jsonc) that is
 * uploaded for one run and deleted after it. Nothing answers without the run's key. It has an accounts database of its own, thrown away with
 * it, and may only read the scan's staging copy. What the databases took for a request comes back in the header X-Load.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { AccountsDb } from "../auth";
import { FEATURES } from "../features";
import site, { type Env } from "../index";
import type { Db } from "../items";
import type { Limits, Rules } from "../me";
import { dayOf } from "../rules";
import { random, sha256 } from "../tokens";
import { plain } from "../traffic";

export interface LoadEnv extends Env { LOAD_KEY?: string }
/** A database's part of one request: queries, ms they ran, ms they were waited for (the time in its queue too), and how many failed. */
export interface Spent { n: number; ran: number; waited: number; failed: number }
export type Took = Record<"accounts" | "scan", Spent> & { /** what went wrong, in the words of the database or of the site */ errors: string[] };
/** What the accounts database has counted. cost: what one use of `record` takes of the credits. */
export interface Counts { lists: number; terms: number; extension: number; search: number; record: number; credits: number }
/** The people of a run: on a trial, with uses that do not run out; and past it, with one use a day and then credits. */
export interface People { trial: string[]; credits: string[] }

const MAIL = "@load.invalid"; // a name that can never be an address
const DAY = 86400_000;
export const took = new AsyncLocalStorage<Took>();
const nothing = (): Spent => ({ n: 0, ran: 0, waited: 0, failed: 0 });

const wrong = (e: unknown) => plain(String((e as Error)?.message ?? e));

interface Statement { bind(...v: unknown[]): Statement; all<T>(): Promise<{ results: T[]; meta?: { duration?: number } }> }
/** A database that notes what each request asks of it. */
export function metered(db: Db | AccountsDb, which: "accounts" | "scan", readOnly = false): Db & AccountsDb {
  const inner = db as unknown as { prepare(sql: string): Statement; batch(s: unknown[]): Promise<unknown> }, real = new WeakMap<object, Statement>();
  const timed = async <T>(run: () => Promise<T>): Promise<T> => {
    const all = took.getStore(), mine = all?.[which], from = Date.now();
    try {
      const out = await run();
      if (mine) mine.ran += (Array.isArray(out) ? out : [out]).reduce((ms, r) => ms + ((r as { meta?: { duration?: number } }).meta?.duration ?? 0), 0);
      return out;
    } catch (e) {
      if (mine) mine.failed++;
      all?.errors.push(`${which}: ${wrong(e)}`);
      throw e;
    } finally {
      if (mine) { mine.n++; mine.waited += Date.now() - from; }
    }
  };
  const wrap = (s: Statement): Statement => {
    const w: Statement = { bind: (...v) => wrap(s.bind(...v)), all: () => timed(() => s.all()) };
    real.set(w, s);
    return w;
  };
  return {
    prepare(sql: string) {
      if (readOnly && !/^\s*(SELECT|WITH)\b/i.test(sql)) throw new Error("The load test only reads this database.");
      return wrap(inner.prepare(sql));
    },
    batch(list: object[]) {
      if (readOnly) throw new Error("The load test only reads this database.");
      return timed(() => inner.batch(list.map((s) => real.get(s) ?? s)));
    },
  } as unknown as Db & AccountsDb;
}

const rows = async <T>(db: AccountsDb, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;

/** Limits nobody reaches in a run, but for `record` without a trial: there the second use of a day takes credits. */
export function loadRules(): Rules {
  const high = 1e9, all: Limits = { visitor: high, member: high, pro: high };
  return {
    on: true, off: [], features: { ...(Object.fromEntries(FEATURES.map((f) => [f, all])) as Rules["features"]), record: { visitor: 1, member: 1, pro: high } },
    caps: { rows: { visitor: high, pro: high }, month: { pro: high }, terms: { visitor: high, pro: high, network: high }, network: high, check: high, download: high, live: 1, codes: 1 },
  };
}

/** Makes the people of a run, `n` of each kind. Refuses a database that has anybody else in it. */
export async function seed(db: AccountsDb, n: number, now = Date.now()): Promise<People> {
  if ((await rows(db, `SELECT 1 FROM user WHERE email NOT LIKE '%${MAIL}' LIMIT 1`)).length) throw new Error("This database has real people in it.");
  await rows(db, "INSERT INTO settings (key, value, at) VALUES ('rules', ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", JSON.stringify(loadRules()), now);
  const people: People = { trial: [], credits: [] }, statements: D1PreparedStatement[] = [];
  const add = (sql: string, ...v: unknown[]) => { statements.push(db.prepare(sql).bind(...v) as unknown as D1PreparedStatement); };
  for (const kind of ["trial", "credits"] as const) for (let i = 0; i < n; i++) {
    const id = random(16), token = `nd_${random(32)}`, at = new Date(now).toISOString(), over = kind === "credits";
    add('INSERT INTO user (id, name, email, "emailVerified", "createdAt", "updatedAt", trial_from, trial) VALUES (?, ?, ?, 1, ?, ?, ?, ?)', id, "Load", `${id.toLowerCase()}${MAIL}`, at, at, over ? 1 : now, over ? 2 : now + 7 * DAY);
    add("INSERT INTO token (id, user_id, name, kind, hash, tail, created) VALUES (?, ?, 'load', 'full', ?, ?, ?)", random(16), id, await sha256(token), token.slice(-4), now);
    if (over) add("INSERT INTO credit_orders (id, user_id, at, credits, price, currency, state, paid, ends) VALUES (?, ?, ?, 1000000, 500, 'usd', 'paid', ?, ?)", random(16), id, now, now, now + 180 * DAY);
    people[kind].push(token);
  }
  for (let i = 0; i < statements.length; i += 90) await (db as unknown as D1Database).batch(statements.slice(i, i + 90));
  return people;
}

export async function counts(db: AccountsDb, now = Date.now()): Promise<Counts> {
  const out: Counts = { lists: 0, terms: 0, extension: 0, search: 0, record: 0, credits: 0 };
  for (const r of await rows<{ feature: string; n: number }>(db, "SELECT feature, sum(n) AS n FROM feature_uses WHERE day >= ? GROUP BY feature", dayOf(now - DAY))) if (Object.hasOwn(out, r.feature)) out[r.feature as keyof Counts] = r.n;
  out.credits = (await rows<{ n: number }>(db, "SELECT count(DISTINCT use) AS n FROM credit_spends"))[0]?.n ?? 0;
  return out;
}

/** Kept, not made for each request: the site remembers settings and people by the database object. */
const kept = new WeakMap<object, LoadEnv>();
function around(env: LoadEnv): LoadEnv {
  let e = kept.get(env.ACCOUNTS!);
  if (!e) kept.set(env.ACCOUNTS!, (e = { ...env, ACCOUNTS: metered(env.ACCOUNTS!, "accounts"), DB: metered(env.DB!, "scan", true) }));
  return e;
}

export default {
  async fetch(req: Request, env: LoadEnv, ctx: ExecutionContext): Promise<Response> {
    // compared as hashes, so how long it takes says nothing about the key
    if (!env.LOAD_KEY || (await sha256(req.headers.get("X-Load-Key") ?? "")) !== (await sha256(env.LOAD_KEY))) return new Response("This takes the key of the run.", { status: 403 });
    const url = new URL(req.url);
    try {
      if (url.pathname === "/load/seed" && req.method === "POST") return Response.json(await seed(env.ACCOUNTS!, Math.min(1000, Number(url.searchParams.get("n")) || 1)));
      if (url.pathname === "/load/counts") return Response.json(await counts(env.ACCOUNTS!));
      if (url.pathname === "/load/items") return Response.json((await env.DB!.prepare("SELECT count(*) AS n FROM items").bind().all<{ n: number }>()).results[0]);
    } catch (e) {
      return Response.json({ error: String((e as Error).message ?? e) }, { status: 500 });
    }
    const mine: Took = { accounts: nothing(), scan: nothing(), errors: [] };
    // what the site throws would be Cloudflare's own page, which does not say why
    const res = await took.run(mine, () => site.fetch(req, around(env), ctx)).catch((e) => { mine.errors.push(`site: ${wrong(e)}`); return new Response("", { status: 500 }); });
    const out = new Response(res.body, res);
    // a header is plain letters
    out.headers.set("X-Load", JSON.stringify({ ...mine, errors: [...new Set(mine.errors)].map((x) => x.replace(/[^\x20-\x7e]/g, "?")) }));
    return out;
  },
};
