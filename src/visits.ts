/**
 * Who came to the site, for the usage page of the admin: read from Cloudflare Web Analytics, whose script Cloudflare adds to
 * every page, through its GraphQL API. Needs a token that may read the account's analytics (ANALYTICS_TOKEN) and the account's id.
 * Older days come from a sample of the page views, weighed by Cloudflare: small numbers there are rounded.
 */
import { HOME } from "./home";
import type { AdminVisits, MonitorRange } from "./me";
import { spanOf } from "./traffic";

export interface VisitsEnv { ANALYTICS_TOKEN?: string; CLOUDFLARE_ACCOUNT_ID?: string }

const HOUR = 3600_000, HOST = new URL(HOME).host, SHOWN = 10;
const group = (name: string, by: string, order: string, limit: number) => `${name}: rumPageloadEventsAdaptiveGroups(filter: $f, limit: ${limit}, orderBy: [${order}]) { count sum { visits } dimensions { ${by} } }`;
const QUERY = `query ($a: String!, $f: AccountRumPageloadEventsAdaptiveGroupsFilter_InputObject!) { viewer { accounts(filter: { accountTag: $a }) {
${group("hours", "datetimeHour", "datetimeHour_ASC", 1000)}
${group("pages", "requestPath", "count_DESC", SHOWN)}
${group("sources", "refererHost", "sum_visits_DESC", SHOWN)}
${group("countries", "countryName", "sum_visits_DESC", SHOWN)}
} } }`;

type Row = { count: number; sum: { visits: number }; dimensions: Record<string, string | null> };
type Answer = { data?: { viewer?: { accounts?: Record<"hours" | "pages" | "sources" | "countries", Row[]>[] } } | null; errors?: { message: string }[] | null };

/** /api/admin/visits. state "off": no token to read with. "failed": Cloudflare refused or did not answer. */
export async function visits(env: VisitsEnv, range: MonitorRange, now = Date.now()): Promise<AdminVisits> {
  const { hours, step, first } = spanOf(range, now), points = Array<number>(hours / step).fill(0);
  const out: AdminVisits = { now, range, step: step * HOUR, from: first * HOUR, state: "off", visits: 0, views: 0, points, pages: [], sources: [], countries: [] };
  if (!env.ANALYTICS_TOKEN || !env.CLOUDFLARE_ACCOUNT_ID) return out;
  const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");
  try {
    const r = await fetch("https://api.cloudflare.com/client/v4/graphql", {
      method: "POST", headers: { Authorization: `Bearer ${env.ANALYTICS_TOKEN}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ query: QUERY, variables: { a: env.CLOUDFLARE_ACCOUNT_ID, f: { AND: [{ bot: 0 }, { requestHost: HOST }, { datetime_geq: iso(out.from) }, { datetime_leq: iso(now) }] } } }),
    });
    const body = (await r.json()) as Answer, got = body.data?.viewer?.accounts?.[0];
    if (!r.ok || body.errors?.length || !got) throw new Error(body.errors?.[0]?.message ?? `HTTP ${r.status}, no account in the answer`);
    for (const h of got.hours) {
      const at = Math.floor((Date.parse(h.dimensions.datetimeHour ?? "") / HOUR - first) / step);
      if (!(at in points)) continue;
      points[at] += h.sum.visits;
      out.visits += h.sum.visits;
      out.views += h.count;
    }
    const list = (rows: Row[], by: string, n: (r: Row) => number) => rows.map((x) => ({ name: x.dimensions[by] ?? "", n: n(x) })).filter((x) => x.n > 0);
    // a page opened from another page of the site is no visit, so the site itself falls out of its own sources
    return { ...out, state: "ok", pages: list(got.pages, "requestPath", (x) => x.count), sources: list(got.sources, "refererHost", (x) => x.sum.visits), countries: list(got.countries, "countryName", (x) => x.sum.visits) };
  } catch (e) {
    console.error("visits:", e);
    return { ...out, state: "failed", visits: 0, views: 0, points: points.map(() => 0) };
  }
}
