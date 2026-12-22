/**
 * Writes every mail the site can send, filled with made-up facts, to a folder: open the .html files in a browser.
 * Nothing is sent.
 *
 *   bun run mails [DIR]        (default: mails/)
 */
import { join } from "node:path";
import { alertMail, type Alert } from "../src/alerts";
import { HOME } from "../src/home";
import { loginCode, notice, type Mail } from "../src/mail";
import { staleMessage } from "../src/watch";

const dir = process.argv[2] ?? "mails", day = "2026-12-22", host = new URL(HOME).host;
const alerts: Alert[] = [
  { day, kind: "GO", term: "sample usage meter", score: 78, text: "first entrant 3 days ago; leader 240 users, 80/day; no follower yet" },
  { day, kind: "WATCH", term: "sample chat export", score: 55, text: "first entrant 6 days ago; leader 90 users, 15/day; followers grow too (4/day)" },
  { day, kind: "WATCH", term: "sample voice notes", score: 51, text: "first entrant 2 days ago; leader 31 users, 16/day; weak signal" },
  { day, kind: "delisted", term: "sample tab saver", id: "a".repeat(32), text: "Sample Tab Saver (4,000 users) left the store" },
  { day, kind: "low_rating", term: "sample page translator", id: "b".repeat(32), text: "Sample Translator (12,000 users) is rated 2.6 from 180 ratings" },
];
const mails: Record<string, Mail> = {
  "login-code-en": loginCode("en", "482913", host),
  "login-code-zh": loginCode("zh", "482913", host),
  alerts: alertMail(day, alerts, HOME),
  "scan-missing": notice({ ...staleMessage("2026-12-20", Date.parse(`${day}T00:30:00Z`))!, action: { label: "Open the scan workflow", href: HOME } }),
};
for (const [name, m] of Object.entries(mails)) {
  await Bun.write(join(dir, `${name}.html`), m.html);
  await Bun.write(join(dir, `${name}.txt`), `Subject: ${m.subject}\n\n${m.text}`);
  console.log(`${name}: ${m.subject}`);
}
