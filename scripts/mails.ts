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
import { letter, loginCode, notice, requestAnswer, requestReceived, winAnswer, type Mail } from "../src/mail";
import { addDays, lastDay } from "../src/places";
import { sponsorMail, type SponsorFacts, type SponsorNews } from "../src/sponsormail";
import type { DayData, Gap, Verdict } from "../src/types";
import { SCAN_RUNS, staleMessage } from "../src/watch";
import { SAMPLE, weeklyMail, weekOf } from "../src/weeklymail";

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
  "win-answer-en": winAnswer("en", { name: "Sample Tab Saver", text: "Hello,\n\nSample Tab Saver is on the Wins page now." }),
  "win-answer-zh": winAnswer("zh", { name: "Sample Tab Saver", text: "你好，\n\nSample Tab Saver 已经展示在成果页上。" }),
  "letter-en": letter({ lang: "en", subject: "Nichedawn will be down for a short while on 5 January", body: "Hello {name},\n\nNichedawn will be down on **5 January** from 02:00 to 02:30 (UTC).\n\n# What stays\n\n- Your account\n- The list you follow\n\nMore on the [blog](https://nichedawn.com/blog)." }, { name: "Dana", email: "dana@example.com" }, { page: `${HOME}/app/mail-off?k=sample`, press: `${HOME}/api/mail-off?k=sample` }),
  ...Object.fromEntries((["en", "zh"] as const).map((l) => [`weekly-${l}`, weeklyMail(l, weekOf(Date.parse("2026-12-21T00:30:00Z")), SAMPLE, { name: "Sample Works", address: "1-2-3 Sample, Tokyo 100-0000" }, { page: `${HOME}/app/mail-off?k=sample&of=weekly`, press: `${HOME}/api/mail-off?k=sample&of=weekly` }, "2026-12-10")])),
  alerts: alertMail(day, dayAlerts(day, await read(before)), HOME),
  "scan-missing": notice({ ...staleMessage("2026-12-20", Date.parse("2026-12-22T00:30:00Z"))!, action: { label: "See the scan's runs on GitHub", href: SCAN_RUNS } }),
};
const start = "2027-01-11";
const sponsor: SponsorFacts = { name: "Sample Kit", line: "Store screenshots from a template", zh: "用模板做商店截图", places: ["table", "rail"], start, ends: lastDay(start), price: 78, said: null, pay: "https://buy.stripe.com/sample", due: Date.parse("2027-01-08"), by: "7 January", today: addDays(start, -6) };
const NEWS: SponsorNews[] = ["asked", "change-asked", "approved", "paid", "live", "ending", "declined", "lapsed", "words-ok", "words-no", "longer", "stopped", "refunded"];
const WORD = { en: "Please say what it does for somebody who has never heard of it.", zh: "请写明它能做什么，让第一次听说的人也看得懂。" };
for (const l of ["en", "zh"] as const) for (const w of NEWS) mails[`sponsor-${w}-${l}`] = sponsorMail(l, w, { ...sponsor, by: l === "zh" ? "1 月 7 日" : sponsor.by, said: ["change-asked", "declined", "words-no", "stopped", "longer"].includes(w) ? WORD[l] : null });

for (const [name, m] of Object.entries(mails)) {
  await Bun.write(join(dir, `${name}.html`), m.html);
  await Bun.write(join(dir, `${name}.txt`), `Subject: ${m.subject}\n\n${m.text}`);
  console.log(`${name}: ${m.subject}`);
}
