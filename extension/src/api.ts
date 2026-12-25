/**
 * Requests to the site, with the ways they can fail told apart: no network, no token where the site asks for one (401),
 * the limits (429, one a minute and one a day, shown as "try again later" and never retried by itself), and any other error answer.
 * The data files (/data/...) are static and not rate limited, the answers to 60 a minute.
 */
import { readListed } from "../../src/listed";
import type { ItemPage } from "../../src/items";
import type { SitePanel } from "../../src/sitepanel";
import type { DayMeta } from "../../src/types";
import { INSTALLED, SITE } from "./config";

export type Failure = "offline" | "login" | "busy" | "spent" | "stopped" | "error";

/** Where the token comes from: the panel and the service worker each say once (token.ts). */
let token: () => Promise<string | null> = async () => null;
export const useToken = (from: () => Promise<string | null>) => { token = from; };

export class ApiError extends Error {
  constructor(public kind: Failure, public status = 0, message = "") {
    super(message || kind);
  }
}

async function get(path: string): Promise<Response> {
  let r: Response;
  const mine = await token();
  try {
    // shown by the site as a page, the person's own login on the site counts
    r = await fetch(SITE + path, { credentials: INSTALLED ? "omit" : "same-origin", ...(mine ? { headers: { Authorization: `Bearer ${mine}` } } : {}) });
  } catch {
    throw new ApiError("offline");
  }
  if (r.status === 401) throw new ApiError("login", 401);
  // the limit per minute says to come back in a minute, the one per day when the next day begins
  if (r.status === 429) throw new ApiError(((await r.json().catch(() => null)) as { resets?: number } | null)?.resets ? "spent" : "busy", 429);
  if (!r.ok) {
    let msg = "";
    try {
      const said = (await r.json()) as { error?: unknown; stopped?: boolean };
      if (said.stopped) throw new ApiError("stopped", r.status);
      msg = String(said.error ?? "");
    } catch (e) {
      if (e instanceof ApiError) throw e; // anything else is no JSON
    }
    throw new ApiError("error", r.status, msg);
  }
  return r;
}

const json = async <T>(path: string): Promise<T> => {
  const r = await get(path);
  try {
    return (await r.json()) as T;
  } catch {
    throw new ApiError("error", r.status, "not JSON");
  }
};

/** One fetch per file and panel session: the files change once a day. */
const memo = new Map<string, Promise<unknown>>();
function once<T>(key: string, make: () => Promise<T>): Promise<T> {
  let p = memo.get(key) as Promise<T> | undefined;
  if (!p) {
    p = make();
    memo.set(key, p);
    p.catch(() => memo.delete(key)); // a failed fetch is tried again next time
  }
  return p;
}
export const forget = () => memo.clear();

export const days = () => once("days", () => json<Record<string, DayMeta>>("/data/index/days.json"));
/** every extension in the store, to compare the installed ones with on this computer (installed.ts) */
export const listed = () => once("listed", async () => {
  const r = await get("/data/listed.bin");
  try {
    return readListed(await r.arrayBuffer());
  } catch (e) {
    throw new ApiError("error", r.status, String((e as Error)?.message ?? e));
  }
});
/** one extension with its readings, or null when no scan has read it */
export const item = (id: string) => once(`item:${id}`, () => json<ItemPage>(`/api/item/here?id=${id}`).catch((e) => { if (e instanceof ApiError && e.status === 404) return null; throw e; }));
/** the extensions made for a website */
export const here = (site: string) => once(`site:${site}`, () => json<SitePanel>(`/api/sites/here?s=${encodeURIComponent(site)}`));
