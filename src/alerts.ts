/**
 * Alerts: what is new on a day compared with the day before. A term that became GO or WATCH (or went
 * from WATCH to GO), and every new opening (see gaps.ts). The feed (/feed.xml), the Slack message and
 * the e-mail are all written from this list (scripts/notify.ts sends the last two).
 */
import { APP } from "./config";
import type { DayData, Gap } from "./types";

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

const x = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const LABEL: Record<Alert["kind"], string> = { GO: "GO", WATCH: "WATCH", delisted: "Delisted", stale: "Stale leader", low_rating: "Low-rated leader" };
export const alertTitle = (a: Alert) => `${LABEL[a.kind]}: ${a.term || a.text}`;
export const alertPath = (a: Alert) => (a.term ? `/term?t=${encodeURIComponent(a.term)}` : `/day/${a.day}`);

/** The Atom feed. `origin` is the site's address, e.g. https://example.com. */
export function atom(alerts: Alert[], origin: string): string {
  // the scan finishes around 07:40 JST
  const at = (day: string) => `${day}T08:00:00+09:00`;
  const entries = alerts.map((a) => `<entry><id>tag:nichedawn,${a.day}:${x(a.kind)}:${x(a.term)}:${a.id ?? ""}</id><title>${x(alertTitle(a))}</title>
<updated>${at(a.day)}</updated><link href="${x(origin + APP + alertPath(a))}"/><summary>${x(a.text)}${a.score !== undefined ? ` (score ${a.score})` : ""}</summary></entry>`);
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom"><title>Nichedawn alerts</title><id>${x(origin)}/feed.xml</id>
<link rel="self" href="${x(origin)}/feed.xml"/><link href="${x(origin)}/"/><author><name>Nichedawn</name></author>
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

export function emailBody(day: string, alerts: Alert[], origin = ""): { subject: string; html: string; text: string } {
  const top = alerts.find((a) => a.kind === "GO") ?? alerts[0];
  const rows = alerts.map((a) => {
    const name = x(a.term || a.text);
    return `<tr><td style="padding:4px 12px 4px 0;white-space:nowrap"><b>${LABEL[a.kind]}</b></td><td style="padding:4px 12px 4px 0">${link(a, origin) ? `<a href="${x(link(a, origin))}">${name}</a>` : name}</td><td style="padding:4px 0;color:#555">${a.term ? x(a.text) : ""}</td></tr>`;
  });
  return {
    subject: `Nichedawn ${day}: ${alerts.length} new${top ? ` (${alertTitle(top)})` : ""}`.slice(0, 150),
    html: `<p>What changed in the Chrome Web Store scan of ${day}.</p><table style="border-collapse:collapse;font:14px system-ui,sans-serif">${rows.join("")}</table>${origin ? `<p><a href="${x(origin + APP)}/day/${day}">Open the day</a></p>` : ""}`,
    text: alerts.map((a) => `${LABEL[a.kind]}: ${a.term || a.text}${a.term ? ` - ${a.text}` : ""}`).join("\n"),
  };
}
