/**
 * Requests to the site, with the three ways they can fail told apart: no network, the instant check's
 * rate limit (429, shown as "try again later" and never retried by itself), and any other error answer.
 * The data files (/data/...) are static and not rate limited; /api/check is limited to 10 a minute.
 */
import type { Brief } from "../../src/brief";
import type { CheckResult } from "../../src/live";
import type { DayMeta, TermIndex } from "../../src/types";
import { termsFromCsv, type Term, type TermHistory } from "../../web/lib/model";
import { CHECKS_PER_MINUTE, SITE } from "./config";

export type Failure = "offline" | "busy" | "error";

export class ApiError extends Error {
  constructor(public kind: Failure, public status = 0, message = "") {
    super(message || kind);
  }
}

async function get(path: string): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(SITE + path, { credentials: "omit" });
  } catch {
    throw new ApiError("offline");
  }
  if (r.status === 429) throw new ApiError("busy", 429);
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
/** each term's status and early score on each scan day (the band under the trend) */
export const history = () => once("history", () => json<TermHistory>("/data/index/history.json"));
export const judged = (day: string) => once(`judged:${day}`, async () =>
  new Map<string, Term>(termsFromCsv(await (await get(`/data/runs/${day}/judged.csv`)).text()).map((t) => [t.term, t])));
export const briefs = (day: string) => once(`briefs:${day}`, () => json<Record<string, Brief>>(`/data/runs/${day}/briefs.json`));

/** Times of the instant checks sent in this panel, to stay under the site's limit without asking it. */
const sent: number[] = [];
export function check(term: string, now = Date.now()): Promise<CheckResult> {
  while (sent.length && now - sent[0] >= 60_000) sent.shift();
  if (sent.length >= CHECKS_PER_MINUTE) return Promise.reject(new ApiError("busy", 429));
  sent.push(now);
  return json<CheckResult>(`/api/check?term=${encodeURIComponent(term)}`);
}
