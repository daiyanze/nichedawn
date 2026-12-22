/**
 * What this visitor follows: terms and extensions, kept in this browser only (localStorage "follow"), never sent
 * anywhere but in the addresses of /api/follow and the feed /follow.xml (src/follow.ts). No account.
 */
import { kept } from "../../lean";

export interface Followed { t: string[]; i: string[] }
const KEY = "follow";
const MAX = 50;

export function followed(): Followed {
  try {
    const v = JSON.parse(kept.get(KEY) ?? "{}") as Partial<Followed>;
    return { t: Array.isArray(v.t) ? v.t.filter((x) => typeof x === "string") : [], i: Array.isArray(v.i) ? v.i.filter((x) => typeof x === "string") : [] };
  } catch {
    return { t: [], i: [] };
  }
}

const save = (f: Followed) => {
  kept.set(KEY, f.t.length || f.i.length ? JSON.stringify(f) : null);
  dispatchEvent(new CustomEvent("follow"));
};

export const isFollowed = (kind: keyof Followed, key: string) => followed()[kind].includes(key);

/** Follow or stop following; true when it is followed afterwards. False too when the list is full. */
export function toggleFollow(kind: keyof Followed, key: string): boolean {
  const f = followed();
  const has = f[kind].includes(key);
  if (!has && f[kind].length >= MAX) return false;
  f[kind] = has ? f[kind].filter((x) => x !== key) : [key, ...f[kind]];
  save(f);
  return !has;
}

/** The query that names the list: t=term,term&i=id,id */
export const followQuery = (f = followed()) =>
  [f.t.length ? `t=${f.t.map(encodeURIComponent).join(",")}` : "", f.i.length ? `i=${f.i.join(",")}` : ""].filter(Boolean).join("&");

/** The feed of the list, as a feed reader needs it: a whole address. `key`: the person's feed key, where the site asks for one. */
export const feedUrl = (f = followed(), key = "") => `${location.origin}/follow.xml?${followQuery(f)}${key ? `&k=${key}` : ""}`;
