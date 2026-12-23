/**
 * What the status page watches, how a check is made, and what one check changes. A part counts as down only when two
 * checks in a row found it so, each of which already asked twice: one lost packet is no outage. Then the time counts
 * from the first of the two.
 *
 * Pure but for `look`, which asks the site over the internet as a visitor does.
 */
export const PARTS = ["site", "data", "accounts", "mcp", "scan"] as const;
export type Part = (typeof PARTS)[number];
/** late: it works, but shows yesterday's data. That is told, and not counted as time down. */
export type State = "up" | "down" | "late";
/** null: this check cannot say, for example how fresh the data is while nothing answers. */
export type Reading = Record<Part, State | null>;

const MINUTE = 60_000;
export const STATUS = {
  timeoutMs: 10_000,
  /** before a check that found something down asks again */
  againMs: 5_000,
  /** two failed checks further apart than this are two events, not one */
  nextWithinMs: 5 * MINUTE,
  /** without a check for this long the page says that it does not know */
  staleMs: 5 * MINUTE,
  days: 90,
  /** when in Tokyo the day's data should be on the site: the deploy starts at 08:00, and GitHub may start it late */
  dueHour: 10,
};

export const utcDay = (at: number) => new Date(at).toISOString().slice(0, 10);
/** The newest day of data the site should show by now. The scan counts its days in Tokyo. */
export const dueDay = (now: number) => utcDay(now + (9 - STATUS.dueHour) * 3600_000);

type Get = (url: string, init?: RequestInit) => Promise<Response>;

/** Asks every part once. */
export async function look(home: string, get: Get, now: number): Promise<Reading> {
  const ask = async <T>(path: string, read: (r: Response) => T | Promise<T>, init: RequestInit = {}): Promise<T | null> => {
    try {
      return await read(await get(home + path, { ...init, signal: AbortSignal.timeout(STATUS.timeoutMs), headers: { "User-Agent": "nichedawn-status", ...(init.headers as Record<string, string>) } }));
    } catch {
      return null;
    }
  };
  const page = (path: string) => ask(path, async (r) => (await r.text()).includes("Nichedawn") && r.ok);
  const [front, app, health, mcp] = await Promise.all([
    page("/"), page("/app"),
    // src/healthz.ts: 503 when a database does not answer, and which one
    ask("/api/health", async (r) => ({ status: r.status, body: (await r.json()) as { data?: boolean; accounts?: boolean; day?: string } })),
    // without a token it answers that it needs one, which is an answer; 429 is one too
    ask("/mcp", (r) => r.status < 500 && r.status !== 404, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }),
  ]);
  const as = (ok: boolean | null) => (ok ? "up" : "down");
  // an answer that does not speak of a part (an older version of the site, a copy without accounts) says nothing about it
  const says = (ok: unknown): State | null => (!health || health.status >= 500 && typeof ok !== "boolean" ? "down" : typeof ok === "boolean" ? as(ok) : null);
  const day = health?.body.day;
  return { site: as(front && app), data: says(health?.body.data), accounts: says(health?.body.accounts), mcp: as(mcp), scan: day ? (day >= dueDay(now) ? "up" : "late") : null };
}

/** One check: asked again when something was down, and the second answer counts. */
export async function check(home: string, get: Get, now: number, wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))): Promise<Reading> {
  const first = await look(home, get, now);
  if (!Object.values(first).includes("down")) return first;
  await wait(STATUS.againMs);
  return look(home, get, now);
}

/** What is known of a part. `first`: when a failure was seen that the next check has yet to confirm. */
export interface Now { part: Part; state: State; since: number; at: number; first: number | null }
/** What a check changes: the part's state, the checks to add to the day, and an incident that ends or begins. */
export interface Change { now: Now; down: number; late: number; ends: boolean; begins: number | null }

export function step(part: Part, was: Now | undefined, seen: State, at: number): Change {
  const state = was?.state ?? "up";
  const stay: Now = { part, state, since: was?.since ?? at, at, first: null };
  if (seen === "down" && state !== "down") {
    const first = was?.first ?? null;
    if (first === null || at - first > STATUS.nextWithinMs) return { now: { ...stay, first: at }, down: 0, late: 0, ends: false, begins: null };
    return { now: { ...stay, state: "down", since: first }, down: 2, late: 0, ends: state !== "up", begins: first };
  }
  const count = { down: Number(seen === "down"), late: Number(seen === "late") };
  if (seen === state) return { now: stay, ...count, ends: false, begins: null };
  return { now: { ...stay, state: seen, since: at }, ...count, ends: state !== "up", begins: seen === "up" ? null : at };
}
