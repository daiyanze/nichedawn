/**
 * The scheduled mail: what changed since the last one in the terms and extensions somebody follows, and new extensions that look like one of theirs (alike.ts). The administrator sets every how many days it
 * goes out, on which day and at what hour (/app/admin/mail). It was weekly at first, hence the names here. Only to people who turned it on
 * themselves, on the account page. Nothing changed: no mail. Each one can be turned off with its link or with the mail program's own button.
 *
 * It is sent by Resend and not by Cloudflare like the other mail: Cloudflare Email Service is for transactional mail only
 * (developers.cloudflare.com/email-service/reference/faq/), and a problem with this mail must not stop the login codes. The administrator's
 * sample takes the same way once the key is there, to try the key and the domain before anybody else gets a mail. Without a key, as on staging,
 * it goes through Cloudflare.
 *
 * Japan's act on specified e-mail asks for consent given beforehand, a record of it, and in each mail the sender's name and address and a way
 * to turn it off. The name and address are typed in on /app/admin/mail and kept in the settings: this repository is public. Nothing goes out without them.
 */
import type { Person } from "./account";
import { alikeNews, toldAlike, type AlikeNews } from "./alike";
import type { AccountsDb } from "./auth";
import { listChange, type ChangeKind, type ItemChange } from "./change";
import { APP, CONTACT, MINE, WEEKLY } from "./config";
import type { Read } from "./digest";
import { CALL, FOLLOW_DAYS, followItems, termDays, type FollowItem } from "./follow";
import { listOf } from "./follows";
import { HOME } from "./home";
import { missingTable, type Db } from "./items";
import { heading, footer, link, sendMail, small, table, frame, type Mail, type MailLang, type Row } from "./mail";
import { MailError, offLinks, type MailingEnv } from "./mailing";
import type { AdminWeekly, AlikeHit, Feature, Followed, MailPlan, MailTimes, Rules, WeeklySender } from "./me";
import { proUntil } from "./pro";
import { trialOf } from "./trial";
import { holdsOf, isOff, limitOf, rulesOf, dayOf } from "./rules";
import { hmac } from "./tokens";
import type { TermIndex } from "./types";
import { tokyoDay } from "./watch";

export interface WeeklyEnv extends MailingEnv { DB?: Db; RESEND_KEY?: string; STAGE?: string }
const FEATURE = "weekly" satisfies Feature;

const all = async <T>(db: AccountsDb, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;
const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86400_000).toISOString().slice(0, 10);

const between = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400_000);
const clock = (now: number) => ({ today: tokyoDay(now), hour: new Date(now + 9 * 3600_000).getUTCHours() });

/** The days a mail tells about, both included. In Tokyo's days, like the scan. */
export interface Period { from: string; to: string }
/** The latest mail that is due, by its day; null before the first one. */
export function issueOf(p: MailPlan, now: number): string | null {
  const past = between(p.first, clock(now).today);
  return past < 0 ? null : addDays(p.first, past - (past % p.every));
}
/** The day of the next one. Today still counts until its hour begins. */
export function nextIssue(p: MailPlan, now: number): string {
  const { today, hour } = clock(now), last = issueOf(p, now);
  return last === null ? p.first : last === today && hour < p.hour ? today : addDays(last, p.every);
}
export async function planOf(db: AccountsDb): Promise<MailPlan> {
  const [row] = await all<{ value: string }>(db, "SELECT value FROM settings WHERE key = 'weekly-plan'");
  return row ? (JSON.parse(row.value) as MailPlan) : WEEKLY.plan;
}

// ---------------------------------------------------------------- what changed

export interface Move { before: number; after: number }
/** One term or extension with something to tell. */
export interface TermNews { term: string; call: string; was: string | null; entrants: Move | null; leader: Move | null; users: number }
export interface ItemNews { id: string; name: string; users: number | null; moved: Move | null; gone: boolean; changes: ItemChange[] }
/** alike: new extensions like one on their list on My extensions (alike.ts). */
export interface News { terms: TermNews[]; items: ItemNews[]; quiet: number; alike: AlikeNews[] }

/** Big enough to be news: small counts jump by themselves. */
const moved = (before: number, after: number): Move | null => (Math.abs(after - before) >= Math.max(WEEKLY.leastUsers, before * WEEKLY.share) ? { before, after } : null);

/** A term against its last reading before these days, or null when these days brought nothing. */
export function termNews(idx: TermIndex, term: string, w: Period): TermNews | null {
  const at = termDays(idx, term), days = Object.keys(at).filter((d) => d <= w.to).sort(), last = days.at(-1), before = days.filter((d) => d < w.from).at(-1);
  if (!last || last < w.from) return null;
  const [entrants, , leader, , call] = at[last], base = { term, call, users: leader };
  if (!before) return { ...base, was: null, entrants: null, leader: null };
  const old = at[before], news = { ...base, was: old[4], entrants: old[0] === entrants ? null : { before: old[0], after: entrants }, leader: moved(old[2], leader) };
  return news.was !== call || news.entrants || news.leader ? news : null;
}

const KINDS: ChangeKind[] = ["name", "publisher", "summary", "version", "perms", "hosts"];
/** An extension over these days, or null. Two changes of the same kind are told as one, and one that was taken back is none. */
export function itemNews(x: FollowItem, w: Period): ItemNews | null {
  const upTo = x.readings.filter((r) => r.day <= w.to), last = upTo.at(-1), before = upTo.filter((r) => r.day < w.from).at(-1) ?? upTo[0];
  const changes = KINDS.flatMap((kind) => {
    const of = x.changes.filter((c) => c.kind === kind && c.day >= w.from && c.day <= w.to), first = of[0], end = of.at(-1);
    if (!first || !end || first.before === end.after) return [];
    const c = { ...end, before: first.before }, l = kind === "perms" || kind === "hosts" ? listChange(c.before, c.after) : null;
    return l && !l.added.length && !l.removed.length ? [] : [c];
  });
  const news = { id: x.id, name: x.name, users: last?.users ?? x.users, moved: before && last && moved(before.users, last.users), gone: !!x.gone && x.gone >= w.from && x.gone <= w.to, changes };
  return news.moved || news.gone || changes.length ? { ...news, moved: news.moved ?? null } : null;
}

/** All of somebody's list: what has news, and how many have none. */
export function newsOf(list: Followed, idx: TermIndex, items: FollowItem[], w: Period, alike: AlikeNews[] = []): News {
  const terms = list.t.flatMap((t) => termNews(idx, t, w) ?? []), news = items.flatMap((x) => itemNews(x, w) ?? []);
  return { terms, items: news, alike, quiet: list.t.length + list.i.length - terms.length - news.length };
}
const some = (n: News) => n.terms.length + n.items.length + n.alike.length > 0;

// ---------------------------------------------------------------- the mail

const n = (v: number) => v.toLocaleString("en-US");
const cut = (s: string, most: number) => (s.length > most ? `${s.slice(0, most - 1).trimEnd()}…` : s);
const few = (list: string[], and: (left: number) => string, comma: string) => (list.length > 5 ? list.slice(0, 4).join(comma) + and(list.length - 4) : list.join(comma));

interface Words {
  call: Record<string, string>; terms: string; items: string; users: string; judged: string;
  first: string; from: (a: string, b: string) => string; entrants: (m: Move) => string; leader: (m: Move) => string;
  moved: (m: Move) => string; gone: string; change: (c: ItemChange) => string; join: string;
  one: (name: string, what: string) => string; many: (count: number, names: string) => string; week: (w: Period) => string; quiet: (count: number) => string;
  like: string; name: (h: AlikeHit) => string; alike: (x: AlikeNews) => string; judge: string; openMine: string; ofMany: (count: number, names: string) => string;
  open: string; by: (s: WeeklySender) => string; ask: string; since: (day: string) => string; off: string; sample: string; noSender: WeeklySender;
}
const list = (c: ItemChange, t: { add: string; drop: string; comma: string; more: (left: number) => string; join: string }) => {
  const { added, removed } = listChange(c.before, c.after);
  return [added.length && t.add + few(added, t.more, t.comma), removed.length && t.drop + few(removed, t.more, t.comma)].filter(Boolean).join(t.join);
};
const EN = { comma: ", ", more: (left: number) => ` and ${left} more`, join: ", " }, ZH = { comma: "、", more: (left: number) => `等 ${left + 4} 项`, join: "，" };
const date = (day: string, lang: string) => new Date(day).toLocaleDateString(lang, { month: "long", day: "numeric", timeZone: "UTC" });
const WORDS: Record<MailLang, Words> = {
  en: {
    call: CALL, terms: "Terms", items: "Extensions", users: "users", judged: "call",
    first: "checked for the first time", from: (a, b) => `${a} to ${b}`, entrants: (m) => `new extensions ${n(m.before)} to ${n(m.after)}`, leader: (m) => `biggest one ${n(m.before)} to ${n(m.after)} users`,
    moved: (m) => `${n(m.before)} to ${n(m.after)} users`, gone: "left the store",
    change: (c) => ({
      name: () => `renamed from “${cut(c.before, 80)}”`, summary: () => `new summary: “${cut(c.after, 140)}”`, version: () => `version ${c.before} to ${c.after}`, publisher: () => `publisher name ${cut(c.before, 60)} to ${cut(c.after, 60)}`,
      perms: () => list(c, { add: "new permissions ", drop: "permissions gone ", ...EN }), hosts: () => list(c, { add: "new sites ", drop: "sites gone ", ...EN }),
    })[c.kind](),
    join: ", ", one: (name, what) => `${name}: ${what}`, many: (count, names) => `${count} things you follow changed: ${names}`,
    week: (w) => `${date(w.from, "en-GB")} to ${date(w.to, "en-GB")}`, quiet: (count) => (count === 1 ? "Nothing new on the other one you follow." : `Nothing new on the other ${count} you follow.`),
    like: "Much like yours", name: (h) => (h.how === "same" ? "same name" : h.how === "letter" ? "name one letter apart" : `name ${h.n === 1 ? "1 word" : `${h.n} words`} apart`),
    alike: (x) => `new, much like your ${cut(x.mine, 60)}: ${WORDS.en.name(x.hit)}, descriptions ${x.hit.alike}% alike, launched ${x.hit.created}`,
    judge: "Whether one is a copy is for you to say. My extensions has how to report one, and there you can mark those that are none.", openMine: "Open My extensions", ofMany: (count, names) => `${count} things to tell you: ${names}`,
    open: "Open Following", by: (s) => `Sent by ${s.name}, ${s.address}.`, ask: "Questions:", since: (day) => `You turned on this mail on ${day}.`, off: "Turn it off", sample: "Sample", noSender: { name: "(sender's name)", address: "(sender's address)" },
  },
  zh: {
    call: { G: "现在做", W: "观察", S: "跳过" }, terms: "关键词", items: "插件", users: "用户数", judged: "判定",
    first: "第一次检查", from: (a, b) => `判定从“${a}”变为“${b}”`, entrants: (m) => `新插件从 ${n(m.before)} 个到 ${n(m.after)} 个`, leader: (m) => `最大的一个从 ${n(m.before)} 到 ${n(m.after)} 用户`,
    moved: (m) => `用户从 ${n(m.before)} 到 ${n(m.after)}`, gone: "已从商店下架",
    change: (c) => ({
      name: () => `改名，原名“${cut(c.before, 80)}”`, summary: () => `新简介：“${cut(c.after, 140)}”`, version: () => `版本从 ${c.before} 到 ${c.after}`, publisher: () => `发布者名称从 ${cut(c.before, 60)} 改为 ${cut(c.after, 60)}`,
      perms: () => list(c, { add: "新增权限 ", drop: "去掉权限 ", ...ZH }), hosts: () => list(c, { add: "新增网站 ", drop: "去掉网站 ", ...ZH }),
    })[c.kind](),
    join: "，", one: (name, what) => `${name}：${what}`, many: (count, names) => `你关注的 ${count} 项有变化：${names}`,
    week: (w) => `${date(w.from, "zh-CN")}到${date(w.to, "zh-CN")}`, quiet: (count) => `你关注的另外 ${count} 项没有明显变化。`,
    like: "和你的很像", name: (h) => (h.how === "same" ? "同名" : h.how === "letter" ? "名字差一个字母" : `名字差 ${h.n} 个词`),
    alike: (x) => `新上架，和你的“${cut(x.mine, 60)}”很像：${WORDS.zh.name(x.hit)}，简介 ${x.hit.alike}% 相同，${x.hit.created} 上线`,
    judge: "是不是仿冒由你判断。“我的插件”页有举报办法，也可以标记不是仿冒的。", openMine: "打开我的插件", ofMany: (count, names) => `有 ${count} 条消息：${names}`,
    open: "打开关注页", by: (s) => `发件人：${s.name}，${s.address}。`, ask: "有疑问请写信到", since: (day) => `你在 ${day} 开启了这封邮件。`, off: "退订", sample: "样例", noSender: { name: "（发件人姓名）", address: "（发件人地址）" },
  },
};

const termNote = (t: Words, x: TermNews) => [
  x.was === null ? t.first : x.was !== x.call && t.from(t.call[x.was] ?? x.was, t.call[x.call] ?? x.call), x.entrants && t.entrants(x.entrants), x.leader && t.leader(x.leader),
].filter(Boolean).join(t.join);
const itemNote = (t: Words, x: ItemNews) => [x.gone && t.gone, x.moved && t.moved(x.moved), ...x.changes.map(t.change)].filter(Boolean).join(t.join);

/** off: the addresses that turn it off (mailing.ts). since: the day they turned it on. No sender: only in a sample. */
export function weeklyMail(lang: MailLang, w: Period, news: News, sender: WeeklySender | null, off: { page: string; press: string }, since: string, sample = false): Mail {
  const t = WORDS[lang];
  // a new call before all, then the ones with the biggest leader
  const terms = [...news.terms].sort((a, b) => Number(b.was !== b.call) - Number(a.was !== a.call) || b.users - a.users).map((x): Row => ({ name: x.term, href: `${HOME}${APP}/term?t=${encodeURIComponent(x.term)}`, note: termNote(t, x), figure: t.call[x.call] ?? x.call }));
  // the biggest first, what left the store before all
  const items = [...news.items].sort((a, b) => Number(b.gone) - Number(a.gone) || (b.users ?? 0) - (a.users ?? 0)).map((x): Row => ({ name: x.name, href: `${HOME}${APP}/item?id=${x.id}`, note: itemNote(t, x), figure: x.users === null ? "" : n(x.users) }));
  // to the store: that is where whoever made theirs looks, and reports it
  const alike = news.alike.map((x): Row => ({ name: x.hit.name, href: `https://chromewebstore.google.com/detail/x/${x.hit.id}`, note: t.alike(x), figure: x.hit.users === null ? "" : n(x.hit.users) }));
  const rows = [...alike, ...items, ...terms], title = rows.length === 1 ? t.one(cut(rows[0].name, 60), cut(rows[0].note!, 80)) : (alike.length ? t.ofMany : t.many)(rows.length, cut(rows.slice(0, 3).map((r) => cut(r.name, 40)).join(lang === "zh" ? "、" : ", "), 110));
  const quiet = news.quiet ? t.quiet(news.quiet) : "", following = `${HOME}${APP}/following`, own = `${HOME}${APP}/mine`, by = t.by(sender ?? t.noSender), on = t.since(since), gap = lang === "zh" ? "" : " ";
  const part = (name: string, label: string, of: Row[]) => (of.length ? table(name, label, of) : "");
  const text = (name: string, of: Row[]) => (of.length ? `${name}\n${of.map((r) => `- ${r.name}${r.figure && ` (${r.figure})`}: ${r.note}\n  ${r.href}`).join("\n")}\n\n` : "");
  return {
    subject: sample ? `${t.sample}: ${title}` : title,
    html: frame({ lang, title, preview: rows.map((r) => `${r.name}: ${r.note}`).join(". ").slice(0, 150),
      body: heading(title) + small(t.week(w)) + (alike.length ? `${part(t.like, t.users, alike)}<div style="height:12px"></div>${small(t.judge)}${link(t.openMine, own)}` : "") + part(t.items, t.users, items) + part(t.terms, t.judged, terms) + (quiet && `<div style="height:20px"></div>${small(quiet)}`) + (rows.length > alike.length ? link(t.open, following) : "")
        + footer([`${by}${gap}${t.ask}`, { label: CONTACT, href: `mailto:${CONTACT}` }, on, { label: t.off, href: off.page }]) }),
    text: `${title}\n${t.week(w)}\n\n${text(t.like, alike)}${alike.length ? `${t.judge}\n${t.openMine}: ${own}\n\n` : ""}${text(t.items, items)}${text(t.terms, terms)}${quiet && `${quiet}\n\n`}${rows.length > alike.length ? `${t.open}: ${following}\n\n` : ""}${by}${gap}${t.ask} ${CONTACT}\n${on}${gap}${t.off}: ${off.page}\n`,
    headers: { "List-Unsubscribe": `<${off.press}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}

// ---------------------------------------------------------------- asking for it

/**
 * Turns it on or off. `week` is the day up to which somebody has been told, that day not included: the next mail begins there, whatever happens to
 * the plan in between, so no day is left out or told twice. The first mail looks back as far as the ones after it. `every` is what they were told
 * about how often it comes.
 */
export async function setWeekly(db: AccountsDb, user: string, on: boolean, now = Date.now()): Promise<void> {
  if (!on) { await all(db, "UPDATE weekly SET off_at = ? WHERE user_id = ? AND off_at IS NULL", now, user); return; }
  const p = await planOf(db), today = tokyoDay(now), back = addDays(nextIssue(p, now), -p.every);
  await all(db, `INSERT INTO weekly (user_id, at, week, every) VALUES (?1, ?2, ?3, ?4)
    ON CONFLICT (user_id) DO UPDATE SET at = CASE WHEN off_at IS NULL THEN at ELSE excluded.at END, every = CASE WHEN off_at IS NULL THEN every ELSE excluded.every END,
      week = CASE WHEN off_at IS NULL THEN week ELSE max(week, excluded.week) END, off_at = NULL, error = NULL`, user, now, back < today ? back : today, p.every);
}
/** Who is due for a mail of the day `?1` that comes every `?2` days: not yet told, and never sooner than they were told it would come. */
const DUE = "off_at IS NULL AND week < ?1 AND (every <= ?2 OR julianday(?1) - julianday(week) >= every)";
/** For the account page: whether somebody has it, how often it comes and when the next one does. */
export async function weeklyFor(db: AccountsDb, user: string, now = Date.now()): Promise<{ on: boolean; plan: MailTimes }> {
  const [p, [mine]] = await Promise.all([planOf(db), all<{ week: string; every: number }>(db, "SELECT week, every FROM weekly WHERE user_id = ? AND off_at IS NULL", user)]);
  let next = nextIssue(p, now);
  while (mine && mine.every > p.every && between(mine.week, next) < mine.every) next = addDays(next, p.every);
  return { on: !!mine, plan: { every: Math.max(p.every, mine?.every ?? 0), next } };
}

/** Once a day: that somebody had asked for it is kept a while after they turned it off, then it goes. */
export const sweepWeekly = (db: AccountsDb, now = Date.now()) => all(db, "DELETE FROM weekly WHERE off_at < ?", now - WEEKLY.keepOffDays * 86400_000);

export async function senderOf(db: AccountsDb): Promise<WeeklySender | null> {
  const [row] = await all<{ value: string }>(db, "SELECT value FROM settings WHERE key = 'weekly'");
  return row ? (JSON.parse(row.value) as WeeklySender) : null;
}

// ---------------------------------------------------------------- the sending

/** What became of one mail. again: it can go out tomorrow. stop: so can all that are left, there is no use in trying them now. why: in Resend's words, for the administrator's own sample only. */
interface Sent { error: string | null; again?: boolean; stop?: boolean; why?: string }
async function resend(key: string, to: string, m: Mail, once: string, post: typeof fetch): Promise<Sent> {
  const init = {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": once },
    body: JSON.stringify({ from: `${WEEKLY.from.name} <${WEEKLY.from.address}>`, to: [to], subject: m.subject, html: m.html, text: m.text, headers: m.headers }),
  };
  // no answer says nothing about whether it was taken. The same key within a day is the same mail, so once more is safe
  const ask = () => post("https://api.resend.com/emails", { ...init, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  const r = (await ask()) ?? (await ask());
  if (!r) return { error: "no answer" };
  if (r.ok) return { error: null };
  const said = (await r.json().catch(() => null)) as { name?: string; message?: string } | null, error = `${r.status} ${said?.name ?? ""}`.trim();
  // the key, the domain or the plan: the same for everybody
  const stop = r.status === 401 || r.status === 403 || r.status === 429;
  return { error, again: stop || r.status >= 500, stop, why: said?.message };
}

/** Staging only, where the key is never there (staging.ts). */
const canTry = (env: WeeklyEnv) => env.STAGE === "staging" && !!env.EMAIL && !env.RESEND_KEY;

/** One of them is over before the next begins. */
const daysFor = (p: MailPlan) => Math.min(WEEKLY.days, p.every);

/** What a run waits for before anything goes out. */
const ready = async (env: WeeklyEnv, now: number) => ({ running: !isOff((await rulesOf(env, now)).rules, FEATURE), key: !!env.RESEND_KEY, sender: await senderOf(env.ACCOUNTS!) });

/**
 * From the cron trigger of each hour. At the hour that is set, on the day of a mail and for whoever is left on the next days, up to WEEKLY.perRun
 * people a day. Each is marked as dealt with before their mail goes out: a run that is cut off leaves somebody without a mail, never with two.
 * Whom it does not reach in time gets those days with the next one. Returns how many went out.
 * trial: the button on staging, which has no cron trigger and no key: as if the day and the hour had come, through Cloudflare, which staging.ts lets reach
 * its administrators only. Nothing else is different.
 */
export async function sendWeekly(env: WeeklyEnv, read: Read, now = Date.now(), post: typeof fetch = fetch, trial = false): Promise<number> {
  const db = env.ACCOUNTS;
  if (!db || !env.DB || !env.AUTH_SECRET || !(env.RESEND_KEY || (trial && canTry(env)))) return 0;
  const set = await planOf(db), plan = trial ? { ...set, first: tokyoDay(now), hour: clock(now).hour } : set, day = issueOf(plan, now), { today, hour } = clock(now);
  if (!day || hour !== plan.hour || between(day, today) >= daysFor(plan)) return 0;
  const { running, sender } = await ready(env, now);
  if (!running || !sender) return 0;
  const people = await all<{ id: string; email: string; lang: MailLang | null; at: number; week: string }>(db, `SELECT u.id, u.email, u.lang, w.at, w.week FROM (SELECT * FROM weekly WHERE ${DUE}) w JOIN user u ON u.id = w.user_id
    WHERE coalesce(u.banned, 0) = 0 ORDER BY w.week, w.at LIMIT ?3`, day, plan.every, WEEKLY.perRun);
  if (!people.length) return 0;
  const idx = await read<TermIndex | null>("/data/index/terms.json", null), { rules } = await rulesOf(env, now);
  // nobody is told that nothing changed because our own file was missing
  if (!idx) { console.error("scheduled mail: no list of terms"); return 0; }
  const like = await likes(env, rules, people.map((p) => p.id), read, now);
  let sent = 0;
  for (const p of people) {
    const mine = await all(db, "UPDATE weekly SET week = ?, error = NULL WHERE user_id = ? AND week = ? AND off_at IS NULL RETURNING 1", day, p.id, p.week);
    if (!mine.length) continue;
    const back = (error: string) => all(db, "UPDATE weekly SET week = ?, error = ? WHERE user_id = ?", p.week, error, p.id);
    // follow.ts reads back no further than this
    const oldest = addDays(day, -FOLLOW_DAYS - 9), w: Period = { from: p.week < oldest ? oldest : p.week, to: addDays(day, -1) };
    try {
      const person: Person = { id: p.id, name: "", email: p.email };
      const [pro, { trial: free, past }] = await Promise.all([proUntil(db, p.id, now), trialOf(env, p.id, now)]), { member, pro: most } = holdsOf(rules);
      if (limitOf(rules, FEATURE, { person, via: "session", pro, trial: free, past, cookies: [] }) === 0) continue;
      const list = await listOf(db, p.id), news = newsOf(list, idx, await followed(env.DB, list.i, now), w, like(p.id, pro || free ? most : member));
      if (!some(news)) continue;
      const m = weeklyMail(p.lang ?? "en", w, news, sender, await offLinks(env.AUTH_SECRET, p.id, FEATURE), tokyoDay(p.at));
      const r: Sent = trial ? { error: await sendMail(env.EMAIL!, [p.email], m) } : await resend(env.RESEND_KEY!, p.email, m, (await hmac(env.AUTH_SECRET, `weekly:${day}:${p.id}`)).slice(0, 40), post);
      if (r.error) {
        console.error("scheduled mail not sent:", r.error);
        if (r.again) await back(r.error);
        else await all(db, "UPDATE weekly SET error = ? WHERE user_id = ?", r.error, p.id);
        if (r.stop) break;
        continue;
      }
      sent++;
      // extensions told by mail count like those on a page (rules.ts), but nobody loses a mail over it
      const count = "INSERT INTO feature_uses (user_id, day, feature, n) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, day, feature) DO UPDATE SET n = n + excluded.n";
      await db.batch([
        db.prepare("UPDATE weekly SET sent = ? WHERE user_id = ?").bind(now, p.id),
        db.prepare(count).bind(p.id, dayOf(now), FEATURE, 1),
        ...(news.items.length + news.alike.length ? [db.prepare(count).bind(p.id, dayOf(now), "rows", news.items.length + news.alike.length)] : []),
        ...toldAlike(db, p.id, news.alike, now),
      ] as unknown as D1PreparedStatement[]).catch((e) => console.error("scheduled mail, sent but not counted:", e));
    } catch (e) {
      // nothing went out to them yet: the databases may answer again tomorrow
      console.error("scheduled mail:", e);
      await back("the database did not answer").catch(() => {});
      break;
    }
  }
  return sent;
}

/** What to tell these people of new extensions like theirs. Without it the rest of the mail goes out, and the next one makes up for it. */
async function likes(env: WeeklyEnv, rules: Rules, users: string[], read: Read, now: number): Promise<(user: string, most: number) => AlikeNews[]> {
  if (isOff(rules, "mine")) return () => [];
  try { return await alikeNews(env, users, read, now); } catch (e) { console.error("scheduled mail, lookalikes:", e); return () => []; }
}

async function followed(db: Db, ids: string[], now: number): Promise<FollowItem[]> {
  try { return await followItems(db, ids, tokyoDay(now)); } catch (e) { if (missingTable(e)) return []; throw e; }
}

// ---------------------------------------------------------------- the administrator's part of /app/admin/mail

/** For a sample while the administrator's own list has nothing to tell. */
export const SAMPLE: News = {
  terms: [
    { term: "sample usage meter", call: "G", was: "W", entrants: { before: 3, after: 5 }, leader: { before: 240, after: 1100 }, users: 1100 },
    { term: "sample voice notes", call: "W", was: null, entrants: null, leader: null, users: 31 },
  ],
  items: [
    { id: "a".repeat(32), name: "Sample Tab Saver", users: 52_000, moved: { before: 40_000, after: 52_000 }, gone: false, changes: [
      { day: "2026-12-16", kind: "name", before: "Sample Tabs", after: "Sample Tab Saver" }, { day: "2026-12-16", kind: "perms", before: '["storage"]', after: '["storage","tabs","history"]' },
    ] },
    { id: "b".repeat(32), name: "Sample Translator", users: 12_000, moved: null, gone: false, changes: [{ day: "2026-12-18", kind: "summary", before: "Translate pages.", after: "Translate pages, PDFs and subtitles with AI, free." }, { day: "2026-12-18", kind: "version", before: "2.4.0", after: "3.0.0" }] },
    { id: "c".repeat(32), name: "Sample Image Saver", users: 3_000, moved: null, gone: true, changes: [] },
  ],
  quiet: 7,
  alike: [{ item: "d".repeat(32), mine: "Sample Page Notes", hit: { id: "e".repeat(32), name: "Sample Page Notes Pro", summary: "Write notes on any page and find them again.", users: 14, created: "2026-12-17", how: "word", n: 1, alike: 84 } }],
};

/** /api/admin/mail-weekly*. b: what was sent. */
export async function weeklyApi(env: WeeklyEnv, me: Person, what: string, b: Record<string, unknown>, read: Read, now: number, post: typeof fetch = fetch): Promise<object> {
  const db = env.ACCOUNTS!, str = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");
  const page = async (): Promise<AdminWeekly> => {
    const plan = await planOf(db), day = issueOf(plan, now), today = tokyoDay(now), open = day !== null && between(day, today) < daysFor(plan) && (day < today || clock(now).hour >= plan.hour);
    const [r, [c], [left]] = await Promise.all([
      ready(env, now),
      all<{ on: number; sent: number; failed: number; slower: number }>(db, `SELECT count(*) AS "on", coalesce(sum(sent > ?), 0) AS sent, coalesce(sum(error IS NOT NULL), 0) AS failed, coalesce(sum(every > ?), 0) AS slower FROM weekly WHERE off_at IS NULL`, now - 7 * 86400_000, plan.every),
      open ? all<{ wait: number }>(db, `SELECT count(*) AS wait FROM weekly WHERE ${DUE}`, day, plan.every) : [{ wait: 0 }],
    ]);
    return { ...r, ...c, ...left, plan: { ...plan, first: nextIssue(plan, now) }, today, most: WEEKLY.most, perDay: WEEKLY.perRun, room: WEEKLY.perRun * daysFor(plan), trial: canTry(env), email: me.email };
  };
  switch (what) {
    case "mail-weekly":
      return page();
    case "mail-weekly-sender": {
      const s: WeeklySender = { name: str(b.name), address: str(b.address) };
      if (!s.name !== !s.address) throw new MailError(400, "Give both the name and the address.");
      if (s.name.length > 100 || s.address.length > 200) throw new MailError(400, "That is too long.");
      await (s.name ? all(db, "INSERT INTO settings (key, value, at) VALUES ('weekly', ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at", JSON.stringify(s), now) : all(db, "DELETE FROM settings WHERE key = 'weekly'"));
      await all(db, "INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, 'mail-weekly-sender', ?)", now, me.id, s.name ? "set" : "cleared");
      return page();
    }
    case "mail-weekly-plan": {
      const every = Number(b.every), hour = Number(b.hour), first = str(b.first), { today, hour: is } = clock(now);
      if (!Number.isInteger(every) || every < 1 || every > WEEKLY.most) throw new MailError(400, `Give a number of days from 1 to ${WEEKLY.most}.`);
      if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw new MailError(400, "Choose an hour.");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(first) || Number.isNaN(Date.parse(first)) || first < today || first > addDays(today, 365)) throw new MailError(400, "Choose a day from today on, within a year.");
      if (first === today && hour <= is) throw new MailError(400, "That hour is over today. Choose a later one, or another day.");
      const p: MailPlan = { every, first, hour };
      await all(db, "INSERT INTO settings (key, value, at) VALUES ('weekly-plan', ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at", JSON.stringify(p), now);
      await all(db, "INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, 'mail-weekly-plan', ?)", now, me.id, `${every} ${first} ${hour}`);
      return page();
    }
    case "mail-weekly-now": {
      if (!canTry(env)) throw new MailError(404, "Not found.");
      const { running, sender } = await ready(env, now), today = tokyoDay(now), { every } = await planOf(db);
      if (!running || !sender) throw new MailError(400, "Start the feature and fill in the sender first.");
      // as if everybody's last mail had come one interval ago, so that it can be tried again and again
      await all(db, "UPDATE weekly SET week = date(?1, '-' || max(every, ?2) || ' days'), error = NULL WHERE off_at IS NULL", today, every);
      await all(db, "UPDATE mine_alike SET told = NULL");
      const [{ due }] = await all<{ due: number }>(db, `SELECT count(*) AS due FROM weekly WHERE ${DUE}`, today, every);
      return { due, sent: await sendWeekly(env, read, now, post, true), page: await page() };
    }
    case "mail-weekly-sample": {
      if (!env.RESEND_KEY && !env.EMAIL) throw new MailError(503, "This copy of the site cannot send mail.");
      const today = tokyoDay(now), w: Period = { from: addDays(today, -(await planOf(db)).every), to: addDays(today, -1) }, list = await listOf(db, me.id), idx = await read<TermIndex>("/data/index/terms.json", {});
      const own = newsOf(list, idx, env.DB ? await followed(env.DB, list.i, now) : [], w, (await likes(env, (await rulesOf(env, now)).rules, [me.id], read, now))(me.id, MINE.most)), sender = await senderOf(db), off = await offLinks(env.AUTH_SECRET!, me.id, FEATURE);
      for (const lang of ["en", "zh"] as const) {
        const m = weeklyMail(lang, w, some(own) ? own : SAMPLE, sender, off, tokyoDay(now), true);
        if (env.RESEND_KEY) {
          const r = await resend(env.RESEND_KEY, me.email, m, crypto.randomUUID(), post);
          if (r.error) throw new MailError(502, `Resend did not take the mail: ${r.why ?? r.error}`);
          continue;
        }
        const error = await sendMail(env.EMAIL!, [me.email], m);
        if (error) throw new MailError(502, `Cloudflare did not take the mail: ${error}`);
      }
      return { to: me.email, own: some(own) };
    }
  }
  throw new MailError(404, "Not found.");
}
