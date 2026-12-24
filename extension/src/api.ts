/**
 * Requests to the site, with the ways they can fail told apart: no network, no token where the site asks for one (401),
 * the instant check's limits (429, one a minute and one a day, shown as "try again later" and never retried by itself), and any other error answer.
 * The data files (/data/...) are static and not rate limited; /api/check is limited to 10 a minute, the other answers to 60.
 */
import { readListed } from "../../src/listed";
import type { CheckResult } from "../../src/live";
import type { DayMeta, TermIndex } from "../../src/types";
import { termsFromCsv, type Term, type TermAnswer } from "../../web/lib/model";
import { CHECKS_PER_MINUTE, INSTALLED, SITE } from "./config";

export type Failure = "offline" | "login" | "busy" | "spent" | "error";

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
      msg = String(((await r.json()) as { error?: unknown }).error ?? "");
    } catch { /* not JSON */ }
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
export const termIndex = () => once("terms", () => json<TermIndex>("/data/index/terms.json"));
/** one term's latest brief, and its status and early score on each scan day (the band under the trend) */
export const kept = (term: string) => once(`term:${term}`, () => json<TermAnswer>(`/api/term?t=${encodeURIComponent(term)}`));
/** every extension in the store, to compare the installed ones with on this computer (installed.ts) */
export const listed = () => once("listed", async () => {
  const r = await get("/data/listed.bin");
  try {
    return readListed(await r.arrayBuffer());
  } catch (e) {
    throw new ApiError("error", r.status, String((e as Error)?.message ?? e));
  }
});
export const judged = (day: string) => once(`judged:${day}`, async () =>
  new Map<string, Term>(termsFromCsv(await (await get(`/data/runs/${day}/judged.csv`)).text()).map((t) => [t.term, t])));
/** how many days each term of a scan has left */
export const left = (day: string) => once(`left:${day}`, async () => (await json<{ left: Record<string, number | null> }>(`/api/left?day=${day}`)).left);

/** Times of the instant checks sent in this panel, to stay under the site's limit without asking it. */
const sent: number[] = [];
export function check(term: string, now = Date.now()): Promise<CheckResult> {
  while (sent.length && now - sent[0] >= 60_000) sent.shift();
  if (sent.length >= CHECKS_PER_MINUTE) return Promise.reject(new ApiError("busy", 429));
  sent.push(now);
  return json<CheckResult>(`/api/check?term=${encodeURIComponent(term)}`);
}
