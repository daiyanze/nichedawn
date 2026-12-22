/**
 * What people use: one data point in Workers Analytics Engine (dataset nichedawn_usage) for each use of a feature, and the
 * counts read back for the usage page of the admin. A point holds the feature's name and, for MCP, the tool's: nothing of who
 * asked, what they searched for or which address they opened. Nothing in this file may break an answer.
 */
import type { MonitorRange, AdminUsage, Feature } from "./me";
import { spanOf } from "./traffic";

export interface UsageEnv { USAGE?: AnalyticsEngineDataset; USAGE_SQL?: AnalyticsSQLBinding }

const HOUR = 3600_000;
/** The answers only one feature asks for. */
const PATHS: Record<string, Feature> = {
  "/api/check": "check", "/api/items": "search", "/api/item": "extension", "/api/board": "lists", "/api/dev": "publisher", "/api/ports": "ports",
  "/api/signals": "signals", "/api/follow": "following", "/feed.xml": "feed", "/follow.xml": "feed",
  // every opened term page asks this once; the rest of what it reads is shared with other pages
  "/api/stores": "term",
};
export const FEATURES: Feature[] = [...new Set(Object.values(PATHS)), "download", "mcp"];
const ROBOT = /bot\b|crawl|spider|slurp/i;

/** The feature a request is a use of, if any. */
export function featureOf(req: Request, path: string): Feature | null {
  if (req.method !== "GET" || ROBOT.test(req.headers.get("User-Agent") ?? "")) return null;
  // the pages read files of /data/ themselves; one opened from a link is somebody taking the file
  if (path.startsWith("/data/")) return req.headers.get("Sec-Fetch-Mode") === "navigate" ? "download" : null;
  return Object.hasOwn(PATHS, path) ? PATHS[path] : null;
}

export function used(env: UsageEnv, feature: Feature, tool = "") {
  try { env.USAGE?.writeDataPoint({ indexes: [feature], blobs: [feature, tool] }); } catch (e) { console.error("usage:", e); }
}

type Row = { hour: number | string; feature: string; tool: string; n: number | string };
// COUNT(*) is of all uses, also when Analytics Engine kept only a sample of them: this SQL API weighs the rows itself
const SQL = `SELECT toUnixTimestamp(toStartOfHour(timestamp)) AS hour, blob1 AS feature, blob2 AS tool, COUNT(*) AS n
FROM events.analyticsEngine.nichedawn_usage WHERE timestamp >= $start GROUP BY hour, feature, tool`;

/** /api/admin/usage. ready: false when the counts could not be read, or there is nothing to read them with. */
export async function usage(env: UsageEnv, range: MonitorRange, now = Date.now()): Promise<AdminUsage> {
  const { hours, step, first } = spanOf(range, now);
  let rows: Row[] | null = null;
  try {
    rows = (await env.USAGE_SQL?.query<Row>({ query: SQL, params: { start: new Date(first * HOUR).toISOString() } }))?.data ?? null;
  } catch (e) {
    console.error("usage:", e);
  }
  const features = new Map(FEATURES.map((id) => [id, { id, n: 0, points: Array<number>(hours / step).fill(0) }])), tools = new Map<string, number>();
  for (const r of rows ?? []) {
    const f = features.get(r.feature as Feature), n = Number(r.n), at = Math.floor((Number(r.hour) * 1000 / HOUR - first) / step);
    if (!f || !(at in f.points)) continue;
    f.n += n;
    f.points[at] += n;
    if (r.tool) tools.set(r.tool, (tools.get(r.tool) ?? 0) + n);
  }
  return {
    now, range, step: step * HOUR, from: first * HOUR, ready: !!rows,
    features: [...features.values()].sort((a, b) => b.n - a.n),
    tools: [...tools].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n),
  };
}
