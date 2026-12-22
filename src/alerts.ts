/**
 * Alerts: what is new on a day compared with the day before. A term that became GO or WATCH (or went
 * from WATCH to GO), and every new opening (see gaps.ts). The feed (/feed.xml), the Slack message and
 * the e-mail are all written from this list (scripts/notify.ts sends the last two).
 */
import { APP } from "./config";
import { button, esc, frame, list, para, type Mail } from "./mail";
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

/** How many alerts of one kind the mail lists; the rest are on the day's page. */
const MAIL_ROWS = 15;

/** The day's alerts as a mail: what to build first, then what to watch, then the openings. */
export function alertMail(day: string, alerts: Alert[], origin = ""): Mail {
  const top = alerts.find((a) => a.kind === "GO") ?? alerts.find((a) => a.kind === "WATCH") ?? alerts[0];
  const groups = [
    { tone: "go", title: LABEL.GO, of: alerts.filter((a) => a.kind === "GO") },
    { tone: "watch", title: LABEL.WATCH, of: alerts.filter((a) => a.kind === "WATCH") },
    { tone: "open", title: "New openings", of: alerts.filter((a) => a.kind !== "GO" && a.kind !== "WATCH") },
  ] as const;
  const shown = groups.filter((g) => g.of.length);
  const more = (n: number) => `${n} more on the day's page`;
  const intro = `${alerts.length} new in the Chrome Web Store since the scan before.`;
  const page = origin ? `${origin}${APP}/day/${day}` : "";
  return {
    subject: `${top ? alertTitle(top) : "Nothing new"}${alerts.length > 1 ? `, and ${alerts.length - 1} more` : ""} (${day})`.slice(0, 150),
    html: frame({
      title: `What changed on ${day}`, preview: intro,
      body: para(esc(intro)) + shown.map((g) => list(g.tone, `${g.title} (${g.of.length})`, g.of.slice(0, MAIL_ROWS).map((a) => ({ name: a.term || a.text, href: link(a, origin) || undefined, note: a.term ? a.text : undefined }))) +
        (g.of.length > MAIL_ROWS ? para(`<span class="muted" style="font-size:13px;color:#6b6b6b">${more(g.of.length - MAIL_ROWS)}</span>`) : "")).join("") + (page ? button("Open the day", page) : ""),
      why: "You got this because this address receives Nichedawn's alerts.",
    }),
    text: [intro, ...shown.map((g) => [`${g.title} (${g.of.length})`, ...g.of.slice(0, MAIL_ROWS).map((a) => `- ${a.term || a.text}${a.term ? `: ${a.text}` : ""}`), ...(g.of.length > MAIL_ROWS ? [more(g.of.length - MAIL_ROWS)] : [])].join("\n")), ...(page ? [page] : [])].join("\n\n") + "\n",
  };
}
