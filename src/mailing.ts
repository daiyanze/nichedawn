/**
 * Mail an administrator writes to people with an account, on /app/admin/mail: templates, a test, and the sending. Only for
 * news about the service itself: Cloudflare Email Service takes no marketing mail, and advertising needs consent nobody gave.
 *
 * A mail is written as a draft (mail-save, as its writer types) and is in the same list as the sent ones. Its id is made by the
 * page. Sending is in steps. mail-send writes down who gets it, then the page asks for mail-go until nobody waits; each step claims
 * a few people first, so two tabs or a second press never send anybody the same mail twice. A page closed half way goes on
 * later from its list. Everyone gets a mail of their own, in their language (user.lang): no address is shown to anybody else.
 */
import type { Person } from "./account";
import type { AccountsDb, AuthEnv } from "./auth";
import { APP, MAILING } from "./config";
import { HOME } from "./home";
import { addresses, letter, sendMail, wordsFor } from "./mail";
import type { AdminMail, AdminMailing, AdminMailingPage, MailDraft, MailPerson, MailStep, MailTemplate, Tongue, Versions, Words } from "./me";
import { hmac, random } from "./tokens";
import { setWeekly } from "./weeklymail";

export interface MailingEnv extends AuthEnv { ALERT_EMAIL_TO?: string }
export class MailError extends Error { constructor(public status: number, message: string) { super(message); } }

const all = async <T>(db: AccountsDb, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const DAY = 86400_000;

// ---------------------------------------------------------------- turning these mails off

/** mails: what an administrator writes. weekly: the scheduled mail (weeklymail.ts). */
type Kind = "mails" | "weekly";
/** The key in a mail's link: whose it is, and a signature only this site can make. It turns mails of this kind off and nothing else. */
const sign = async (secret: string, id: string, kind: Kind) => (await hmac(secret, `${kind}:${id}`)).slice(0, 32);
export async function offLinks(secret: string, id: string, kind: Kind = "mails") {
  const k = `${encodeURIComponent(id)}.${await sign(secret, id, kind)}${kind === "weekly" ? "&of=weekly" : ""}`;
  return { page: `${HOME}${APP}/mail-off?k=${k}`, press: `${HOME}/api/mail-off?k=${k}` };
}

export const setMails = (db: AccountsDb, id: string, on: boolean, now = Date.now()) =>
  on ? all(db, "DELETE FROM mail_off WHERE user_id = ?", id) : all(db, "INSERT INTO mail_off (user_id, at) VALUES (?, ?) ON CONFLICT (user_id) DO NOTHING", id, now);

/** POST /api/mail-off?k=: the button of our page, or of the mail program (which comes from anywhere: the key is what counts). */
export async function mailOff(req: Request, url: URL, env: AuthEnv): Promise<Response> {
  const say = (status: number, body: object) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  if (req.method !== "POST") return say(405, { error: "Use POST." });
  const k = url.searchParams.get("k") ?? "", dot = k.lastIndexOf("."), id = k.slice(0, dot), kind: Kind = url.searchParams.get("of") === "weekly" ? "weekly" : "mails";
  if (!env.ACCOUNTS || !env.AUTH_SECRET || dot < 1 || k.slice(dot + 1) !== (await sign(env.AUTH_SECRET, id, kind))) return say(404, { error: "This link is not complete. Copy all of it from the mail." });
  if (kind === "weekly") { await setWeekly(env.ACCOUNTS, id, false); return say(200, { ok: true }); }
  // an account deleted since then is not written down again
  if ((await all(env.ACCOUNTS, "SELECT 1 FROM user WHERE id = ?", id)).length) await setMails(env.ACCOUNTS, id, false);
  return say(200, { ok: true });
}

// ---------------------------------------------------------------- the admin page

const TONGUES = ["en", "zh"] as const, NAMED = { en: "English", zh: "Chinese" };
const wordsIn = (b: Record<string, unknown>, l: Tongue) => (b[l] && typeof b[l] === "object" ? b[l] : {}) as Record<string, unknown>;
/** Whole in at least one language, and in no language half. */
function draftOf(b: Record<string, unknown>): MailDraft {
  const of = (l: Tongue): Words => ({ subject: str(wordsIn(b, l).subject).replace(/\s+/g, " "), body: str(wordsIn(b, l).body) }), d: MailDraft = { en: of("en"), zh: of("zh"), must: b.must === true };
  const written = TONGUES.filter((l) => d[l].subject || d[l].body);
  if (!written.length) throw new MailError(400, "Nothing is written yet.");
  for (const l of written) {
    if (!d[l].subject) throw new MailError(400, `The ${NAMED[l]} version has no subject.`);
    if (!d[l].body) throw new MailError(400, `The ${NAMED[l]} version has no text.`);
    if (d[l].subject.length > MAILING.subject || d[l].body.length > MAILING.body) throw new MailError(400, "That is too long.");
  }
  return d;
}
/** The four columns of the text, in the order of COLUMNS. */
const COLUMNS = "subject, body, subject_zh, body_zh", SET = COLUMNS.split(", ").map((c) => `${c} = excluded.${c}`).join(", ");
const flat = (v: Versions) => [v.en.subject, v.en.body, v.zh.subject, v.zh.body];
interface Flat { subject: string; body: string; subject_zh: string; body_zh: string }
const both = <T extends Flat>({ subject, body, subject_zh, body_zh, ...rest }: T) => ({ ...rest, en: { subject, body }, zh: { subject: subject_zh, body: body_zh } });

/** Ids as one bound value: a statement takes only so many of them. */
const idsOf = (v: unknown) => JSON.stringify(Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string"))].slice(0, MAILING.most + 1) : []);
const IN = "IN (SELECT value FROM json_each(?))";

/** The id the page makes for a mail. */
const ID = /^[\w-]{16,64}$/;
const PEOPLE = "SELECT id, email, name, lang, EXISTS (SELECT 1 FROM mail_off o WHERE o.user_id = user.id) AS off FROM user";
const person = (p: MailPerson): MailPerson => ({ ...p, off: !!p.off });

const templates = async (db: AccountsDb): Promise<MailTemplate[]> => (await all<Omit<MailTemplate, Tongue> & Flat>(db, `SELECT id, name, ${COLUMNS}, at FROM mail_templates ORDER BY name, id`)).map(both);

const count = (state: string) => `(SELECT count(*) FROM mail_to t WHERE t.mailing = m.id AND t.state = '${state}') AS "${state}"`;
const MAILINGS = `SELECT m.id, m.at, m.subject, m.body, m.subject_zh, m.body_zh, m.must, m.draft, ${["sent", "failed", "unsure", "off"].map(count).join(", ")},
  (SELECT count(*) FROM mail_to t WHERE t.mailing = m.id AND t.state IN ('wait', 'busy')) AS wait,
  (SELECT count(*) FROM mail_to t WHERE t.mailing = m.id) AS "to" FROM mailings m`;
type Row = Omit<AdminMailing, Tongue> & Flat;
const shown = (m: Row): AdminMailing => ({ ...both(m), must: !!m.must, draft: !!m.draft });
async function one(db: AccountsDb, id: string): Promise<AdminMailing> {
  const [m] = await all<Row>(db, `${MAILINGS} WHERE m.id = ?`, id);
  if (!m) throw new MailError(404, "No such mail.");
  return shown(m);
}
/** Whoever was being sent to when a step was cut off. Nobody knows whether theirs went out, so it is not tried again. */
const settle = (db: AccountsDb, now: number) => all(db, "UPDATE mail_to SET state = 'unsure' WHERE state = 'busy' AND at < ?", now - MAILING.stuckMinutes * 60_000);

/** How many went out, or may have, in the last 24 hours. Cloudflare does not say when its day begins, so any 24 hours count. */
const LATELY = "(SELECT count(*) FROM mail_to WHERE at > ? AND state NOT IN ('wait', 'off'))";
const roomOf = async (db: AccountsDb, now: number) => Math.max(0, MAILING.perDay - (await all<{ n: number }>(db, `SELECT ${LATELY} AS n`, now - DAY))[0].n);

/** Everything under /api/admin/mail*. b: what was sent, or the query of a GET. */
export async function mailApi(env: MailingEnv, me: Person, what: string, b: Record<string, unknown>, now: number): Promise<object> {
  const db = env.ACCOUNTS!, id = str(b.id);
  const log = (did: string, target: string) => all(db, "INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, ?, ?)", now, me.id, did, target);
  switch (what) {
    case "mail": {
      await settle(db, now);
      const [t, m, room] = await Promise.all([templates(db), all<Row>(db, `${MAILINGS} ORDER BY m.draft DESC, m.at DESC, m.id LIMIT 100`), roomOf(db, now)]);
      return { templates: t, mailings: m.map(shown), testTo: addresses(env.ALERT_EMAIL_TO ?? ""), most: MAILING.most, perDay: MAILING.perDay, room } satisfies AdminMail;
    }
    case "mail-one": {
      const [mailing, missed, people] = await Promise.all([
        one(db, id),
        all<AdminMailingPage["missed"][number]>(db, "SELECT u.email, t.state, t.error FROM mail_to t JOIN user u ON u.id = t.user_id WHERE t.mailing = ? AND t.state IN ('failed', 'unsure', 'off') ORDER BY t.state, u.email", id),
        all<MailPerson>(db, `${PEOPLE} WHERE id IN (SELECT user_id FROM mail_to WHERE mailing = ? AND state = 'pick') ORDER BY email`, id),
      ]);
      return { ...mailing, missed, people: people.map(person) } satisfies AdminMailingPage;
    }
    case "mail-save": {
      const ids = idsOf(b.ids), text = (v: unknown, most: number) => (typeof v === "string" ? v : "").slice(0, most);
      const words = (l: Tongue): Words => ({ subject: text(wordsIn(b, l).subject, MAILING.subject), body: text(wordsIn(b, l).body, MAILING.body) });
      if (!ID.test(id)) throw new MailError(400, "The page is out of date. Open it again.");
      // one that was sent meanwhile stays as it was sent
      const open = "EXISTS (SELECT 1 FROM mailings WHERE id = ? AND draft = 1)";
      await db.batch([
        db.prepare(`INSERT INTO mailings (id, at, admin, lang, ${COLUMNS}, must, draft) VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, 1) ON CONFLICT (id) DO UPDATE SET at = excluded.at, admin = excluded.admin, ${SET}, must = excluded.must WHERE draft = 1`)
          .bind(id, now, me.id, ...flat({ en: words("en"), zh: words("zh") }), b.must === true ? 1 : 0),
        db.prepare("DELETE FROM mail_to WHERE mailing = ? AND state = 'pick'").bind(id),
        db.prepare(`INSERT INTO mail_to (mailing, user_id, state) SELECT ?, id, 'pick' FROM user WHERE id ${IN} AND ${open}`).bind(id, ids, id),
      ] as unknown as D1PreparedStatement[]);
      return { ok: true };
    }
    case "mail-drop":
      if (!(await one(db, id)).draft) throw new MailError(400, "This mail was sent.");
      await db.batch(["DELETE FROM mail_to WHERE mailing = ?", "DELETE FROM mailings WHERE id = ? AND draft = 1"].map((q) => db.prepare(q).bind(id)) as unknown as D1PreparedStatement[]);
      return { ok: true };
    case "mail-people": {
      const people = await all<MailPerson>(db, `${PEOPLE} WHERE id ${IN} ORDER BY email`, idsOf(b.ids));
      return { people: people.map(person) };
    }
    case "mail-template": {
      const d = draftOf(b), name = str(b.name).replace(/\s+/g, " ").slice(0, 60), to = id || random(16);
      if (!name) throw new MailError(400, "Give the template a name.");
      const [old] = await all(db, "SELECT 1 FROM mail_templates WHERE id = ?", to);
      if (id && !old) throw new MailError(404, "No such template.");
      if (!old && (await templates(db)).length >= MAILING.templates) throw new MailError(400, "There are too many templates. Delete one first.");
      await all(db, `INSERT INTO mail_templates (id, name, lang, ${COLUMNS}, at) VALUES (?, ?, '', ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET name = excluded.name, ${SET}, at = excluded.at`, to, name, ...flat(d), now);
      await log("mail-template", to);
      return { id: to, templates: await templates(db) };
    }
    case "mail-template-drop":
      await all(db, "DELETE FROM mail_templates WHERE id = ?", id);
      await log("mail-template-drop", id);
      return { templates: await templates(db) };
    case "mail-test": {
      const d = draftOf(b), to = addresses(env.ALERT_EMAIL_TO ?? "");
      if (!to.length) throw new MailError(400, "The secret ALERT_EMAIL_TO is not set.");
      if (!env.EMAIL) throw new MailError(503, "This copy of the site cannot send mail.");
      // each version that is written, as a mail of its own
      for (const l of TONGUES) {
        if (!d[l].body) continue;
        const error = await sendMail(env.EMAIL, to, letter({ lang: l, ...d[l] }, me, d.must ? null : await offLinks(env.AUTH_SECRET!, me.id)));
        if (error) throw new MailError(502, `Cloudflare did not take the mail: ${error}`);
      }
      return { to };
    }
    case "mail-send": {
      const d = draftOf(b), ids = idsOf(b.ids), n = (JSON.parse(ids) as string[]).length;
      if (!ID.test(id)) throw new MailError(400, "The page is out of date. Open it again.");
      if (!n) throw new MailError(400, "Nobody is chosen.");
      if (n > MAILING.most) throw new MailError(400, `One mail goes to ${MAILING.most} people at most.`);
      if (!env.EMAIL) throw new MailError(503, "This copy of the site cannot send mail.");
      // sent already: a second press, or an answer that was lost. The same id is one mail
      if (!(await all(db, "SELECT 1 FROM mailings WHERE id = ? AND draft = 0", id)).length) {
        await db.batch([
          db.prepare(`INSERT INTO mailings (id, at, admin, lang, ${COLUMNS}, must, draft) VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, 0) ON CONFLICT (id) DO UPDATE SET at = excluded.at, admin = excluded.admin, ${SET}, must = excluded.must, draft = 0 WHERE draft = 1`)
            .bind(id, now, me.id, ...flat(d), d.must ? 1 : 0),
          db.prepare("DELETE FROM mail_to WHERE mailing = ? AND state = 'pick'").bind(id),
          db.prepare(`INSERT INTO mail_to (mailing, user_id, state) SELECT ?, u.id, CASE WHEN ? = 0 AND EXISTS (SELECT 1 FROM mail_off o WHERE o.user_id = u.id) THEN 'off' ELSE 'wait' END FROM user u WHERE u.id ${IN} AND NOT EXISTS (SELECT 1 FROM mail_to WHERE mailing = ?)`).bind(id, d.must ? 1 : 0, ids, id),
          db.prepare("INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, 'mail-send', ?)").bind(now, me.id, id),
        ] as unknown as D1PreparedStatement[]);
      }
      return { mailing: await one(db, id), error: null } satisfies MailStep;
    }
    case "mail-retry":
      await one(db, id);
      await all(db, "UPDATE mail_to SET state = 'wait', error = NULL WHERE mailing = ? AND state = 'failed'", id);
      return { mailing: await one(db, id), error: null } satisfies MailStep;
    case "mail-go":
      return step(env, id, now);
  }
  throw new MailError(404, "Not found.");
}

/** Sends to the next few who wait. */
async function step(env: MailingEnv, id: string, now: number): Promise<MailStep> {
  const db = env.ACCOUNTS!;
  await settle(db, now);
  const m = await one(db, id);
  if (!env.EMAIL) throw new MailError(503, "This copy of the site cannot send mail.");
  const mine = await all<{ user_id: string }>(db, "UPDATE mail_to SET state = 'busy', at = ? WHERE mailing = ? AND state = 'wait' AND user_id IN (SELECT user_id FROM mail_to WHERE mailing = ? AND state = 'wait' ORDER BY user_id LIMIT max(0, min(?, ? - " + LATELY + "))) RETURNING user_id", now, id, id, MAILING.atOnce, MAILING.perDay, now - DAY);
  const people = await all<MailPerson>(db, `${PEOPLE} WHERE id ${IN}`, JSON.stringify(mine.map((r) => r.user_id)));
  let stop: string | null = null;
  await Promise.all(people.map(async (p) => {
    let state = "off", error: string | null = null;
    // somebody may have turned them off since the sending began
    if (m.must || !p.off) {
      error = await sendMail(env.EMAIL!, [p.email], letter(wordsFor(m, p.lang), p, m.must ? null : await offLinks(env.AUTH_SECRET!, p.id)));
      // over the limit of the account, not a fault of this address: it waits for the next try
      if (error && /LIMIT/.test(error.split(" ")[0])) { stop = error; state = "wait"; error = null; }
      else state = error ? "failed" : "sent";
    }
    await all(db, "UPDATE mail_to SET state = ?, error = ? WHERE mailing = ? AND user_id = ?", state, error, id, p.id);
  }));
  if (stop) console.error("mailing stopped:", stop);
  const left = await one(db, id);
  if (!stop && left.wait && !(await roomOf(db, now))) return { mailing: left, error: `${MAILING.perDay} mails went out in the last 24 hours. The rest of the day's mail is kept for login codes. Go on tomorrow.` };
  return { mailing: left, error: stop && `Cloudflare takes no more mail for now: ${stop}` };
}

/** Once a day: who got what is not kept for ever. */
export async function sweepMailings(db: AccountsDb, now = Date.now()) {
  const old = now - MAILING.keepDays * DAY;
  await db.batch([
    db.prepare("DELETE FROM mail_to WHERE mailing IN (SELECT id FROM mailings WHERE at < ?)").bind(old),
    db.prepare("DELETE FROM mailings WHERE at < ?").bind(old),
  ] as unknown as D1PreparedStatement[]);
}
