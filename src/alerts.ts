/**
 * Alerts: what is new on a day compared with the day before. A term that became GO or WATCH (or went
 * from WATCH to GO), and every new opening (see gaps.ts). The feed (/feed.xml), the Slack message and
 * the e-mail are all written from this list (scripts/notify.ts sends the last two).
 */
import { APP } from "./config";
import { esc, frame, heading, link as mailLink, small, table, type Mail, type Row } from "./mail";
import type { DayData, Gap, Verdict } from "./types";

export interface Alert {
  day: string;
  kind: "GO" | "WATCH" | Gap["kind"];
  term: string;
  /** one sentence that says why */
  text: string;
  score?: number;
  /** the extension an opening is about */
  id?: string;
}

const gapKey = (g: Gap) => `${g.kind}|${g.term}|${g.id}`;
export const gapText = (g: Gap) =>
  `${g.name} (${g.users.toLocaleString("en-US")} users) ` +
  (g.kind === "delisted" ? "left the store" : g.kind === "stale" ? `has had no update for ${g.days} days` : `is rated ${g.rating} from ${g.ratings} ratings`);

export function dayAlerts(d: DayData, prev?: DayData | null): Alert[] {
  const before = new Map((prev?.verdicts ?? []).map((v) => [v.term, v.verdict]));
  const out: Alert[] = [];
  for (const v of d.verdicts) {
    if (v.verdict === "SKIP") continue;
    const was = before.get(v.term);
    if (was === v.verdict || (was === "GO" && v.verdict === "WATCH")) continue;
    out.push({ day: d.day, kind: v.verdict, term: v.term, score: v.score, text: v.reasons });
  }
  const seen = new Set((prev?.gaps ?? []).map(gapKey));
  for (const g of d.gaps ?? []) if (!seen.has(gapKey(g))) out.push({ day: d.day, kind: g.kind, term: g.term, id: g.id, text: gapText(g) });
  return out;
}

/** Alerts of the last `keep` days, newest day first. `days` must be sorted oldest first. */
export function feedAlerts(days: DayData[], keep = 30): Alert[] {
  return days.map((d, i) => dayAlerts(d, i ? days[i - 1] : null)).slice(-keep).reverse().flat();
}

const LABEL: Record<Alert["kind"], string> = { GO: "Build now", WATCH: "Watch", delisted: "Delisted", stale: "Stale leader", low_rating: "Low-rated leader" };
export const alertTitle = (a: Alert) => `${LABEL[a.kind]}: ${a.term || a.text}`;
export const alertPath = (a: Alert) => (a.term ? `/term?t=${encodeURIComponent(a.term)}` : `/day/${a.day}`);

/** The Atom feed. `origin` is the site's address, e.g. https://example.com. */
export function atom(alerts: Alert[], origin: string): string {
  // the scan finishes around 07:40 JST
  const at = (day: string) => `${day}T08:00:00+09:00`;
  const entries = alerts.map((a) => `<entry><id>tag:nichedawn,${a.day}:${esc(a.kind)}:${esc(a.term)}:${a.id ?? ""}</id><title>${esc(alertTitle(a))}</title>
<updated>${at(a.day)}</updated><link href="${esc(origin + APP + alertPath(a))}"/><summary>${esc(a.text)}${a.score !== undefined ? ` (score ${a.score})` : ""}</summary></entry>`);
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom"><title>Nichedawn alerts</title><id>${esc(origin)}/feed.xml</id>
<link rel="self" href="${esc(origin)}/feed.xml"/><link href="${esc(origin)}/"/><author><name>Nichedawn</name></author>
<updated>${alerts.length ? at(alerts[0].day) : "1970-01-01T00:00:00Z"}</updated>
${entries.join("\n")}
</feed>
`;
}

const link = (a: Alert, origin: string) => (origin ? origin + APP + alertPath(a) : "");

/** A Slack incoming-webhook body (mrkdwn). */
export function slackBody(day: string, alerts: Alert[], origin = ""): { text: string } {
  const m = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
  const lines = alerts.map((a) => {
    const name = m(a.term || a.text);
    return `• *${LABEL[a.kind]}* ${link(a, origin) ? `<${link(a, origin)}|${name}>` : name}${a.term ? `: ${m(a.text)}` : ""}`;
  });
  return { text: [`*Nichedawn ${day}*: ${alerts.length} new`, ...lines].join("\n") };
}

/** How many rows a table of the mail has at most; the rest are on the day's page. */
const MAIL_ROWS = 8;
const n = (x: number) => x.toLocaleString("en-US");
/** "22 December 2026" */
const longDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The leader of a verdict, which judge.ts writes as "Name (users, 9d)". */
const leaderOf = (v?: Verdict) => /^(.*) \((\d+), \d+d\)$/.exec(v?.leader ?? "");

/** What the day comes down to, for the subject and the title. */
function headline(calls: Alert[], openings: number): string {
  const go = calls.filter((a) => a.kind === "GO"), of = go.length ? go : calls, what = go.length ? "build now" : "watch";
  if (of.length) return of.length === 1 ? `One keyword to ${what}: ${of[0].term}` : `${of.length} keywords to ${what}`;
  return `Nothing to build now, ${openings} new opening${openings === 1 ? "" : "s"}`;
}

/** The day's alerts (dayAlerts of `d`) as a mail: the calls with their figures, then the openings, the most used first. */
export function alertMail(d: DayData, alerts: Alert[], origin = ""): Mail {
  const verdicts = new Map(d.verdicts.map((v) => [v.term, v])), gaps = new Map((d.gaps ?? []).map((g) => [gapKey(g), g]));
  const calls = (kind: Alert["kind"]): Row[] => alerts.filter((a) => a.kind === kind).map((a) => {
    const v = verdicts.get(a.term), l = leaderOf(v);
    return { name: a.term, href: link(a, origin) || undefined, note: l ? `led by ${l[1]}` : undefined, cells: [l ? n(Number(l[2])) : "–", v ? n(Math.round(v.leader_pace)) : "–"] };
  });
  // one extension can lead several keywords: it gets one row that names them all
  const openings = (kind: Gap["kind"], cell: (g: Gap) => string[]): Row[] => {
    const of = new Map<string, Gap[]>();
    for (const a of alerts) {
      const g = a.kind === kind && gaps.get(`${a.kind}|${a.term}|${a.id}`);
      if (g) of.set(g.id, [...(of.get(g.id) ?? []), g]);
    }
    return [...of.values()].sort((a, b) => b[0].users - a[0].users)
      .map(([g, ...same]) => ({ name: g.name.length > 60 ? `${g.name.slice(0, 59).trimEnd()}…` : g.name, href: origin ? `${origin}${APP}/item?id=${g.id}` : undefined, note: [g, ...same].map((s) => s.term).filter(Boolean).join(", ") || undefined, cells: [...cell(g), n(g.users)] }));
  };
  const tables: { title: string; columns: string[]; rows: Row[] }[] = [
    { title: LABEL.GO, columns: ["Users", "Per day"], rows: calls("GO") },
    { title: LABEL.WATCH, columns: ["Users", "Per day"], rows: calls("WATCH") },
    { title: "Left the store", columns: ["Users"], rows: openings("delisted", () => []) },
    { title: "Rated low", columns: ["Rating", "Users"], rows: openings("low_rating", (g) => [g.rating === undefined ? "–" : g.rating.toFixed(1)]) },
    { title: "No update for", columns: ["Days", "Users"], rows: openings("stale", (g) => [g.days === null ? "–" : n(g.days)]) },
  ].filter((t) => t.rows.length);
  const called = alerts.filter((a) => a.kind === "GO" || a.kind === "WATCH");
  const title = headline(called, tables.reduce((sum, t) => sum + t.rows.length, 0) - called.length), when = `New in the Chrome Web Store scan of ${longDay(d.day)}`;
  const page = origin ? `${origin}${APP}/day/${d.day}` : "", more = (t: { rows: Row[] }) => (t.rows.length > MAIL_ROWS ? `and ${n(t.rows.length - MAIL_ROWS)} more` : "");
  return {
    subject: title.slice(0, 150),
    html: frame({
      title, preview: when,
      body: heading(title) + small(when) + tables.map((t) => table(t.title, t.columns, t.rows.slice(0, MAIL_ROWS)) + (more(t) ? small(more(t)) : "")).join("") +
        (page ? `<div style="height:20px;line-height:20px">&nbsp;</div>${mailLink("See the whole day", page)}` : ""),
    }),
    text: [title, when, ...tables.map((t) => [`${t.title} (${t.columns.join(", ").toLowerCase()})`, ...t.rows.slice(0, MAIL_ROWS).map((r) => `- ${r.name}: ${r.cells.join(", ")}${r.note ? ` (${r.note})` : ""}`), ...(more(t) ? [more(t)] : [])].join("\n")), ...(page ? [page] : [])].join("\n\n") + "\n",
  };
}
