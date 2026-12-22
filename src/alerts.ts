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

/** How many rows of each kind the mail has at most; the rest are on the day's page. */
const MAIL_CALLS = 8, MAIL_OPENINGS = 3;
const n = (x: number) => x.toLocaleString("en-US");
/** "22 December 2026" */
const longDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
/** Cut at a word, so a name takes two lines of a phone at most. */
const short = (s: string, max = 48) => (s.length <= max ? s : `${s.slice(0, max).replace(/[^\p{L}\p{N}]+[\p{L}\p{N}]*$/u, "")}…`);
const ago = (days: number) => (days >= 730 ? `${Math.floor(days / 365)} years` : `${Math.round(days / 30.4)} months`);

/** The leader of a verdict, which judge.ts writes as "Name (users, 9d)". */
const leaderOf = (v?: Verdict) => /^(.*) \((\d+), \d+d\)$/.exec(v?.leader ?? "");

/** The one thing to know about the day, for the subject and the title: the calls, or else the biggest opening. */
function headline(calls: Alert[], openings: Gap[]): string {
  const go = calls.filter((a) => a.kind === "GO"), of = go.length ? go : calls, what = go.length ? "build now" : "watch";
  if (of.length) return of.length === 1 ? `One keyword to ${what}: ${of[0].term}` : `${of.length} keywords to ${what}`;
  const g = openings.find((o) => o.kind === "delisted") ?? openings[0];
  if (!g) return "Nothing new today";
  return `${short(g.name)} ${g.kind === "delisted" ? "left the store" : g.kind === "stale" ? "is no longer updated" : `is rated ${g.rating}`}`;
}

/** The day's alerts (dayAlerts of `d`) as a mail: the calls, then the openings, the most used first. */
export function alertMail(d: DayData, alerts: Alert[], origin = ""): Mail {
  const verdicts = new Map(d.verdicts.map((v) => [v.term, v])), gaps = new Map((d.gaps ?? []).map((g) => [gapKey(g), g]));
  const calls = alerts.filter((a) => a.kind === "GO" || a.kind === "WATCH");
  // one extension can lead several keywords: it is one opening that names them all
  const found = new Map<string, Gap & { terms: string[] }>();
  for (const a of alerts) {
    const g = gaps.get(`${a.kind}|${a.term}|${a.id}`);
    if (!g) continue;
    const seen = found.get(g.kind + g.id);
    if (seen) seen.terms.push(g.term);
    else found.set(g.kind + g.id, { ...g, terms: g.term ? [g.term] : [] });
  }
  const openings = [...found.values()].sort((a, b) => b.users - a.users);

  const callRows = (kind: Alert["kind"]): Row[] => calls.filter((a) => a.kind === kind).map((a) => {
    const v = verdicts.get(a.term), l = leaderOf(v);
    return { name: a.term, href: link(a, origin) || undefined, note: v && l ? `${n(Math.round(v.leader_pace))} new users a day, led by ${short(l[1])}` : undefined, figure: l ? n(Number(l[2])) : "–" };
  });
  const openingRows = (kind: Gap["kind"], fact: (g: Gap) => string): Row[] => openings.filter((g) => g.kind === kind).map((g) => ({
    name: short(g.name), href: origin ? `${origin}${APP}/item?id=${g.id}` : undefined, figure: n(g.users),
    note: [fact(g), g.terms.length ? `${kind === "delisted" ? "led" : "leads"} ${g.terms.map((t) => `“${t}”`).join(" and ")}` : ""].filter(Boolean).join(", ") || undefined,
  }));
  const tables = [
    { title: LABEL.GO, rows: callRows("GO"), max: MAIL_CALLS },
    { title: LABEL.WATCH, rows: callRows("WATCH"), max: MAIL_CALLS },
    { title: "Left the store", rows: openingRows("delisted", () => ""), max: MAIL_OPENINGS },
    { title: "Rated low", rows: openingRows("low_rating", (g) => `${g.rating} from ${n(g.ratings ?? 0)} ratings`), max: MAIL_OPENINGS },
    { title: "No longer updated", rows: openingRows("stale", (g) => (g.days === null ? "" : `last update ${ago(g.days)} ago`)), max: MAIL_OPENINGS },
  ].filter((t) => t.rows.length).map((t) => ({ title: t.title, rows: t.rows.slice(0, t.max), more: t.rows.length > t.max ? `and ${n(t.rows.length - t.max)} more` : "" }));

  const title = headline(calls, openings), scan = `the scan of ${longDay(d.day)}`;
  const about = `${calls.length ? "" : "No new keyword to build or watch. "}${openings.length ? `${n(openings.length)} new opening${openings.length === 1 ? "" : "s"} in ${scan}.` : `From ${scan}.`}`;
  const page = origin ? `${origin}${APP}/day/${d.day}` : "";
  return {
    subject: title.slice(0, 150),
    html: frame({
      title, preview: about,
      body: heading(title) + small(about) + tables.map((t, i) => table(t.title, i ? "" : "Users", t.rows) + (t.more ? small(t.more) : "")).join("") + (page ? mailLink("See the whole day", page) : ""),
    }),
    text: [title, about, ...tables.map((t) => [t.title, ...t.rows.map((r) => `- ${r.name}: ${r.figure} users${r.note ? `, ${r.note}` : ""}`), ...(t.more ? [t.more] : [])].join("\n")), ...(page ? [page] : [])].join("\n\n") + "\n",
  };
}
