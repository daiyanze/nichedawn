/**
 * Who came to the site, for the visitors page of the admin: read from Cloudflare Web Analytics, whose script Cloudflare adds to
 * every page, through its GraphQL API. Needs a token that may read the account's analytics (ANALYTICS_TOKEN) and the account's id.
 * Older days come from a sample of the page views, weighed by Cloudflare: small numbers there are rounded.
 */
import { HOME } from "./home";
import type { AdminVisits, MonitorRange, VisitBy, VisitFilter, VisitList } from "./me";
import { spanOf } from "./traffic";

export interface VisitsEnv { ANALYTICS_TOKEN?: string; CLOUDFLARE_ACCOUNT_ID?: string }

const HOUR = 3600_000, NOW = 5 * 60_000, HOST = new URL(HOME).host, SHOWN = 50;
/** What the visits can be narrowed to, and Cloudflare's name for it. */
const FIELD: Record<VisitBy, string> = { page: "requestPath", source: "refererHost", country: "countryName", device: "deviceType", browser: "userAgentBrowser", system: "userAgentOS" };
/** In an address: came directly, or from a place that is not known. No host is called that. */
const DIRECT = "direct";
const LISTS: Record<VisitList, VisitBy> = { pages: "page", entries: "page", sources: "source", countries: "country", devices: "device", browsers: "browser", systems: "system" };
const LIST = Object.entries(LISTS) as [VisitList, VisitBy][];

const group = (name: string, by: string, order: string, limit: number, filter = "$f") => `${name}: rumPageloadEventsAdaptiveGroups(filter: ${filter}, limit: ${limit}${order && `, orderBy: [${order}]`}) { count sum { visits }${by && ` dimensions { ${by} }`} }`;
const F = "AccountRumPageloadEventsAdaptiveGroupsFilter_InputObject!";
const QUERY = `query ($a: String!, $f: ${F}, $was: ${F}, $now: ${F}) { viewer { accounts(filter: { accountTag: $a }) {
${group("hours", "datetimeHour", "datetimeHour_ASC", 1000)}
${group("was", "", "", 1, "$was")}
${group("online", "countryName deviceType userAgentBrowser userAgentOS", "", 1000, "$now")}
${LIST.map(([name, by]) => group(name, FIELD[by], name === "pages" ? "count_DESC" : "sum_visits_DESC", SHOWN)).join("\n")}
} } }`;

type Row = { count: number; sum: { visits: number }; dimensions?: Record<string, string | null> };
type Answer = { data?: { viewer?: { accounts?: Record<"hours" | "was" | "online" | VisitList, Row[]>[] } } | null; errors?: { message: string }[] | null };

/** The filters in an address, one value for each thing; what is not known is left out. */
export const filterOf = (p: URLSearchParams): VisitFilter =>
  Object.fromEntries((Object.keys(FIELD) as VisitBy[]).flatMap((by) => { const v = p.get(by)?.slice(0, 300); return v ? [[by, v]] : []; }));

/** /api/admin/visits. state "off": no token to read with. "failed": Cloudflare refused or did not answer. */
export async function visits(env: VisitsEnv, range: MonitorRange, by: VisitFilter = {}, now = Date.now()): Promise<AdminVisits> {
  const { hours, step, first } = spanOf(range, now), none = () => Array<number>(hours / step).fill(0);
  const empty = (state: AdminVisits["state"]): AdminVisits => ({
    now, range, step: step * HOUR, from: first * HOUR, state, visits: 0, views: 0, was: { visits: 0, views: 0 }, online: 0, points: none(), seen: none(),
    pages: [], entries: [], sources: [], countries: [], devices: [], browsers: [], systems: [],
  });
  if (!env.ANALYTICS_TOKEN || !env.CLOUDFLARE_ACCOUNT_ID) return empty("off");
  const out = empty("ok"), iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");
  const only = (Object.entries(by) as [VisitBy, string][]).map(([k, v]) => ({ [FIELD[k]]: v === DIRECT ? "" : v }));
  const between = (from: number, to: object) => ({ AND: [{ bot: 0 }, { requestHost: HOST }, { datetime_geq: iso(from) }, to, ...only] });
  try {
    const r = await fetch("https://api.cloudflare.com/client/v4/graphql", {
      method: "POST", headers: { Authorization: `Bearer ${env.ANALYTICS_TOKEN}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ query: QUERY, variables: {
        a: env.CLOUDFLARE_ACCOUNT_ID, f: between(out.from, { datetime_leq: iso(now) }),
        // as long as this period has lasted so far, right before it
        was: between(2 * out.from - now, { datetime_lt: iso(out.from) }), now: between(now - NOW, { datetime_leq: iso(now) }),
      } }),
    });
    const body = (await r.json()) as Answer, got = body.data?.viewer?.accounts?.[0];
    if (!r.ok || body.errors?.length || !got) throw new Error(body.errors?.[0]?.message ?? `HTTP ${r.status}, no account in the answer`);
    for (const h of got.hours) {
      const at = Math.floor((Date.parse(h.dimensions?.datetimeHour ?? "") / HOUR - first) / step);
      if (!(at in out.points)) continue;
      out.points[at] += h.sum.visits;
      out.seen[at] += h.count;
      out.visits += h.sum.visits;
      out.views += h.count;
    }
    out.was = { visits: got.was[0]?.sum.visits ?? 0, views: got.was[0]?.count ?? 0 };
    // Cloudflare knows no visitors: those with the same country, device, browser and system count as one, unless more visits began
    out.online = Math.max(got.online.length, got.online.reduce((s, x) => s + x.sum.visits, 0));
    // pages are counted in views. A page opened from another page of the site is no visit, so the site itself falls out of its own sources
    for (const [name, k] of LIST) out[name] = got[name].map((x) => ({ name: x.dimensions?.[FIELD[k]] || (k === "source" ? DIRECT : ""), n: name === "pages" ? x.count : x.sum.visits })).filter((x) => x.n > 0);
    return out;
  } catch (e) {
    console.error("visits:", e);
    return empty("failed");
  }
}
