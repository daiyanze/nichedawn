/**
 * Writes every mail the site can send to a folder: open the .html files in a browser. Nothing is sent.
 * The alerts are made up, or those of a real day when its day.json (and the day before's) is given.
 *
 *   bun run mails [DIR] [DAY.json [BEFORE.json]]        (default: mails/)
 */
import { join } from "node:path";
import { alertMail, dayAlerts } from "../src/alerts";
import { REQUESTS } from "../src/config";
import { HOME } from "../src/home";
import { letter, loginCode, notice, requestAnswer, requestReceived, type Mail } from "../src/mail";
import type { DayData, Gap, Verdict } from "../src/types";
import { SCAN_RUNS, staleMessage } from "../src/watch";

const [dir = "mails", file, before] = process.argv.slice(2), host = new URL(HOME).host;

const call = (verdict: Verdict["verdict"], term: string, leader: string, leader_pace: number) => ({ verdict, term, leader, leader_pace, score: 50, reasons: "" }) as Verdict;
const gap = (kind: Gap["kind"], name: string, term: string, users: number, more: Partial<Gap> = {}): Gap => ({ kind, name, term, users, id: "a".repeat(32), days: null, ...more });
const sample = {
  day: "2026-12-22",
  verdicts: [
    call("GO", "sample usage meter", "Sample Meter (240, 3d)", 80),
    call("WATCH", "sample chat export", "Export Sample Chats to PDF and Markdown (1290, 6d)", 215),
    call("WATCH", "sample voice notes", "Sample Notes (31, 2d)", 15.5),
  ],
  gaps: [
    gap("delisted", "Sample Tab Saver", "", 40_000),
    gap("low_rating", "Sample Translator", "sample page translator", 12_000, { rating: 2.6, ratings: 180 }),
    gap("stale", "Sample Image Saver", "sample images as png", 400_000, { days: 932 }),
  ],
} as unknown as DayData;
const read = async (path?: string) => (path ? (JSON.parse(await Bun.file(path).text()) as DayData) : null);
const day = (await read(file)) ?? sample;

const mails: Record<string, Mail> = {
  "login-code-en": loginCode("en", "482913", host),
  "login-code-zh": loginCode("zh", "482913", host),
  "request-received-en": requestReceived("en", { kind: "remove", name: "Sample Tab Saver", days: REQUESTS.days, href: `${HOME}/app/removal?confirm=sample` }),
  "request-received-zh": requestReceived("zh", { kind: "correct", name: "Sample Tab Saver", days: REQUESTS.days, href: `${HOME}/app/removal?confirm=sample` }),
  "request-answer-en": requestAnswer("en", { name: "Sample Tab Saver", text: "Hello,\n\nSample Tab Saver is no longer on Nichedawn, and the daily scan leaves it out from now on." }),
  "letter-en": letter({ lang: "en", subject: "Nichedawn will be down for a short while on 5 January", body: "Hello {name},\n\nNichedawn will be down on **5 January** from 02:00 to 02:30 (UTC).\n\n# What stays\n\n- Your account\n- The list you follow\n\nMore on the [blog](https://nichedawn.com/blog)." }, { name: "Dana", email: "dana@example.com" }, { page: `${HOME}/app/mail-off?k=sample`, press: `${HOME}/api/mail-off?k=sample` }),
  alerts: alertMail(day, dayAlerts(day, await read(before)), HOME),
  "scan-missing": notice({ ...staleMessage("2026-12-20", Date.parse("2026-12-22T00:30:00Z"))!, action: { label: "See the scan's runs on GitHub", href: SCAN_RUNS } }),
};
for (const [name, m] of Object.entries(mails)) {
  await Bun.write(join(dir, `${name}.html`), m.html);
  await Bun.write(join(dir, `${name}.txt`), `Subject: ${m.subject}\n\n${m.text}`);
  console.log(`${name}: ${m.subject}`);
}
