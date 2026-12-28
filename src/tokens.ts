/**
 * Personal tokens: what the Chrome extension, MCP clients and feed readers carry instead of a login. A token is shown
 * once, when it is made; the database keeps its SHA-256 only. The key in a feed address is made from its row's id and the
 * site's secret, so the address can be shown again without keeping it.
 */
import { LOGIN } from "./config";
import type { AccountsDb } from "./auth";

export interface TokenRow { id: string; name: string; tail: string; created: number; used: number | null }
export interface Owner { id: string; name: string; email: string; role: string | null }

export class TokenError extends Error {}

const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
/** `n` random letters and digits, each equally likely (bytes past the last whole round are thrown away). */
export function random(n: number): string {
  let out = "";
  while (out.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n))) if (b < 256 - (256 % ABC.length) && out.length < n) out += ABC[b % ABC.length];
  return out;
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export const sha256 = async (s: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
export async function hmac(secret: string, s: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(s)));
}

/** nd_ and 32 letters: long enough that guessing is hopeless, and easy to find when one is pasted where it should not be. */
const FULL = /^nd_[A-Za-z0-9]{32}$/;
const FEED = /^ndf_[A-Za-z0-9]{16}[0-9a-f]{32}$/;

const rows = async <T>(db: AccountsDb, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;

export const listTokens = (db: AccountsDb, userId: string) => rows<TokenRow>(db, "SELECT id, name, tail, created, used FROM token WHERE user_id = ? AND kind = 'full' ORDER BY created DESC", userId);

export async function makeToken(db: AccountsDb, userId: string, name: string, now = Date.now()): Promise<{ token: string; row: TokenRow }> {
  const called = name.replace(/\s+/g, " ").trim().slice(0, 60);
  if (!called) throw new TokenError("Give the token a name.");
  const token = `nd_${random(32)}`, row: TokenRow = { id: random(16), name: called, tail: token.slice(-4), created: now, used: null };
  // the count is part of the insert, so two requests at once cannot both take the last place
  await rows(db, "INSERT INTO token (id, user_id, name, kind, hash, tail, created) SELECT ?, ?, ?, 'full', ?, ?, ? WHERE (SELECT count(*) FROM token WHERE user_id = ? AND kind = 'full') < ?",
    row.id, userId, row.name, await sha256(token), row.tail, now, userId, LOGIN.tokens);
  if (!(await rows(db, "SELECT 1 FROM token WHERE id = ?", row.id)).length) throw new TokenError(`You have ${LOGIN.tokens} tokens already. Revoke one first.`);
  return { token, row };
}

export const dropToken = (db: AccountsDb, userId: string, id: string) => rows(db, "DELETE FROM token WHERE id = ? AND user_id = ? AND kind = 'full'", id, userId);

const feedKey = async (secret: string, id: string) => `ndf_${id}${(await hmac(secret, `feed:${id}`)).slice(0, 32)}`;

/** The key of this person's feed address: made when first asked for, the same ever after until `fresh` replaces it. */
export async function feedOf(db: AccountsDb, secret: string, userId: string, fresh = false, now = Date.now()): Promise<string> {
  if (fresh) await rows(db, "DELETE FROM token WHERE user_id = ? AND kind = 'feed'", userId);
  const had = await rows<{ id: string }>(db, "SELECT id FROM token WHERE user_id = ? AND kind = 'feed' ORDER BY created LIMIT 1", userId);
  if (had[0]) return feedKey(secret, had[0].id);
  const id = random(16), key = await feedKey(secret, id);
  await rows(db, "INSERT INTO token (id, user_id, name, kind, hash, tail, created) VALUES (?, ?, 'feed', 'feed', ?, ?, ?)", id, userId, await sha256(key), key.slice(-4), now);
  return key;
}

/** Whose token this is; null when it is no token, revoked, of the wrong kind, or its owner is banned. */
export const ownerOf = (db: AccountsDb, token: string, feedToo: boolean, now = Date.now()): Promise<Owner | null> => ownerWith<object>(db, token, feedToo, "", now).then((r) => r && { id: r.id, name: r.name, email: r.email, role: r.role });
/** The same with more about them, read in the same query. more: columns in SQL, each after a comma, where `u` is the row of the person. */
export async function ownerWith<T extends object>(db: AccountsDb, token: string, feedToo: boolean, more: string, now = Date.now()): Promise<(Owner & T) | null> {
  if (!FULL.test(token) && !(feedToo && FEED.test(token))) return null;
  const r = (await rows<Owner & T & { tid: string; used: number | null; banned: number | null; banExpires: string | null }>(db,
    'SELECT t.id AS tid, t.used, u.id, u.name, u.email, u.role, u.banned, u."banExpires"' + more + " FROM token t JOIN user u ON u.id = t.user_id WHERE t.hash = ?", await sha256(token)))[0];
  if (!r || isBanned(r, now)) return null;
  // "last used" is written once an hour at most: a client asks many times a minute
  if (!r.used || now - r.used > 3600_000) await rows(db, "UPDATE token SET used = ? WHERE id = ?", now, r.tid);
  return r;
}

export const isBanned = (u: { banned: number | boolean | null; banExpires: string | null }, now: number) => !!u.banned && !(u.banExpires && Date.parse(u.banExpires) < now);
