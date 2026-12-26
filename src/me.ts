/** The shapes of the account answers, shared by the Worker (account.ts) and the pages. Types only. */
import type { Side } from "./notes";
import type { Ages } from "./reread";

/** See auth.ts. */
export type LoginMode = "off" | "try" | "on";
export type Way = "google" | "github" | "email";

/** What a person follows: terms (t) and extensions by their id (i), the newest first. */
export interface Followed { t: string[]; i: string[] }
/** How often a day a feature may be used. 0: not at all, null: as often as they like. */
export type Limit = number | null;
/** Who may use what (rules.ts). on: false when nobody is stopped and uses are only counted. off: the features stopped for everybody (switches.ts), also while uses are only counted; their numbers wait in features. */
export interface Rules { on: boolean; features: Record<Feature, Limits>; off?: Feature[]; holds?: Holds; caps?: Caps }
/**
 * What nobody gets past in a day, whatever they pay; not saved yet: LIMITS.caps in config.ts. rows: how many extensions the lists, searches
 * and pages hand to one person. terms: how many different terms (seen.ts), network for all free accounts behind one connection. month: rows in LIMITS.monthDays days for one account. network: the same for all free accounts behind one connection. check, download: uses by one person. live: pages of the store read for everybody together. codes: login codes mailed to everybody in any 24 hours.
 */
export interface Caps { rows: { visitor: number; member: number; pro: number }; month: { member: number; pro: number }; terms: { visitor: number; member: number; pro: number; network: number }; network: number; check: number; download: number; live: number; codes: number }
/** How many extensions fit on a list of My extensions (mine.ts), with a login and with Pro. Not saved yet: MINE in config.ts. */
export interface Holds { member: number; pro: number }
/** For somebody without a login, with one, and with Pro. */
export interface Limits { visitor: Limit; member: Limit; pro: Limit }
/** The 429 of somebody who used up a day's uses. cap: nothing that can be bought by the use goes past it (Caps). rows: it is the rows that are used up, and the limits are in rows. month: those of the last LIMITS.monthDays days. terms: it is the different terms. resets: when the next day begins, in ms. member: what a login gives, for somebody without one. pro: what Pro gives, for somebody with a login and without it. */
export interface DayOver { error: string; feature: Feature; limit: number; resets: number; member: { limit: Limit; /** a new account has it for this many days, and then it takes Pro */ days?: number } | null; pro: { limit: Limit } | null; credits?: OverCredits | null; cap?: true; rows?: true; month?: true; terms?: true; /** their free trial is over and this takes Pro now: no day brings it back */ ended?: true }
/** Credits at the end of a day's uses, for somebody with a login: what one more use takes, how many they have, and whether they can buy some. null: this feature takes none, or there are none to have. */
export interface OverCredits { cost: number; left: number; sold: boolean }
/** The languages the site is in. A person's is null until a page has told it. */
export type Tongue = "en" | "zh";

/** The answer of /api/me. closed: the features this person may not use now. off: those stopped for everybody, which the site does not speak of. reread: how often extensions are read again, for the texts that say so. mcpToken: the MCP server wants a personal token. sold: this person can buy Pro. selling: everybody can. sponsoring: this person can ask for a place for a sponsor. pro: until when this person has it, in ms. trial: the same for the free trial (trial.ts). */
export interface Me { login: LoginMode; ways: Way[]; user: { name: string; email: string; admin: boolean; /** an administrator with real charges on: held to the limits like anybody */ held?: true; follows: Followed; lang: Tongue | null; pro: number | null; trial: number | null; /** their trial is over, and what is in `ended` takes Pro. at: when it ended, null: they never had one */ past?: { at: number | null; ended: Feature[] } } | null; /** once a trial is over it takes Pro */ pay?: true; /** how many days a new account has the limits of Pro; not there: none */ trialDays?: number; closed?: Feature[]; off?: Feature[]; reread?: RereadSet; mcpToken?: boolean; sold?: boolean; selling?: boolean; sponsoring?: boolean }

/** The answer of /api/account. */
export interface AccountPage {
  name: string;
  email: string;
  created: string;
  ways: Way[];
  linked: string[];
  tokens: { id: string; name: string; tail: string; created: number; used: number | null }[];
  feed: string;
  /** false: they turned off the mails an administrator writes to people with an account */
  mails: boolean;
  /** the scheduled mail (weeklymail.ts); null when it is not for them and they do not have it */
  weekly: boolean | null;
  /** of that mail: every how many days, and the day of the next (theirs, once it is on) */
  plan: MailTimes;
  /** the language mails to them are in */
  lang: Tongue | null;
  sessions: { id: string; agent: string; seen: string; here: boolean }[];
}

/**
 * GET /api/account/uses: what this person has left today. features: how often each was used today, and how often a day somebody
 * with a login may (0: closed, null: no limit). inForce: false while uses are only counted and nobody is stopped. admin: the
 * limits shown do not hold for this person. most: the end of a day that credits do not go past either. pro: they are the ones of Pro. trial: they are too, but only until then, in ms (trial.ts), and after is what a free account gets. resets: when the next day of counting begins, in ms.
 */
export interface UsesToday { features: { id: Feature; used: number; /** of those, the ones credits paid for: they take nothing from the limit */ paid?: number; limit: Limit; most: Limit; after?: Limit }[]; inForce: boolean; admin: boolean; pro: boolean; trial?: number | null; /** the trial is over, and what is closed takes Pro */ past?: boolean; /** what is said of a trial that still goes: after it takes Pro */ pay?: boolean; resets: number; credits: CreditsLeft }
/** sold: this person can buy some. How many credits somebody has, how many of them are gone first and when (ends, in ms; null without any), and what one use of each feature takes once the day's uses are used up (0: it takes none). */
export interface CreditsLeft { sold: boolean; left: number; next: number; ends: number | null; costs: Record<Feature, number> }

/** GET /api/mine (mine.ts). most: how many fit on this person's list, pro: how many with Pro. */
export interface MinePage { list: MineItem[]; most: number; pro: number }
/** over: past what fits without Pro, so nothing is read for it. facts: null as well while the scan has not read it. win: where it is on its way to the Wins page. */
export interface MineItem { id: string; name: string; term: string; over: boolean; win: "open" | "shown" | null; facts: MineFacts | null }
export interface MineFacts {
  category: string | null; launched: string | null; read: string;
  history: import("./change").Reading[]; latest: import("./change").Reading | null; week: import("./change").Change | null; gone: string | null;
  cohort: Cohort | null;
}
/**
 * The extensions launched from one day to another that are still in the store. n: how many show a user count, uncounted: how many
 * more do not. below: whole percent of the n with fewer users than this one. median, top: what the middle one has, and what a
 * place in the top tenth takes. All three null when n is too small; category: the same among its category, null when that is.
 */
export interface Cohort { from: string; to: string; n: number; uncounted: number; below: number | null; median: number | null; top: number | null; category: { n: number; below: number } | null }

/** A new extension that looks like one on somebody's list (alike.ts). how, n: its name against theirs, as on NameHit. alike: percent of the words of both descriptions that they share. */
export interface AlikeHit { id: string; name: string; summary: string; users: number | null; created: string; how: NameHit["how"]; n: number; alike: number }
/** GET /api/mine/alike. on: false when an administrator turned it off. day: of the list it was looked up in. list: by the extension on the list, only those with one; more: past the ones in hits; passed: marked by this person as no copy. */
export interface AlikePage { on: boolean; day: string; days: number; list: Record<string, { hits: AlikeHit[]; more: number; passed: AlikeHit[] }> }

/** POST /api/listing (listing.ts). read: the day of what is said about the extension itself; null for a draft. known: how many of the others have their languages, permissions and privacy policy read. */
export interface ListingPage {
  term: string; id: string | null; name: string; summary: string | null; read: string | null; known: number; enough: number; notes: ListingNote[];
  others: { id: string; name: string; summary: string | null; users: number; inName: boolean; inSummary: boolean; langs: number | null }[];
}
/** One of the others with all that is compared, and POST /api/listing without an item: the others alone, for a draft that stays in the browser. */
export interface ListPeer extends Side { id: string; users: number }
export interface ListPeers { term: string; words: string[]; others: ListPeer[] }
/** One thing the check found. n of `of`: how many of the others do it; yes: whether this one does. mine, theirs: a number, and the middle one of theirs or the limit. */
export interface ListingNote {
  id: "nameLong" | "noSummary" | "summaryLong" | "manifest" | "twins" | "name" | "summary" | "summaryShort" | "languages" | "sites" | "permissions" | "privacy" | "rating" | "updated";
  state: "fix" | "look" | "ok"; yes?: boolean; n?: number; of?: number; mine?: number; theirs?: number; list?: { name: string; n: number }[];
}

// ---------------------------------------------------------------- the admin pages (admin.ts)

/** ways: the logins connected; none means codes by e-mail. */
export interface AdminUser { id: string; email: string; name: string; ways: string[]; created: string; last: number | null; tokens: number; today: number; state: UserState }
/** odd: far more requests today than people usually make. */
export type UserState = "ok" | "odd" | "banned" | "admin";
/** /api/admin/users: one page of the list, how many match, how many there are and how many stand out. */
export interface AdminUsers { users: AdminUser[]; found: number; all: number; odd: number }
/** /api/admin/user: one person. usual is what people read on a usual day. */
export interface AdminUserPage extends AdminUser {
  usual: number;
  tokenList: { name: string; tail: string; used: number | null }[];
  sessions: number;
  days: { day: string; web: number; token: number; limited: number }[];
  /** every feature: how often it was used in the same days and today, and how often a day this person may (0: closed to them, null: no limit), the most used first */
  features: { id: Feature; n: number; today: number; limit: Limit }[];
  /** the limits stop people; false while uses are only counted */
  inForce: boolean;
  /** extensions handed to them today, and how many a day they may get at most */
  rows: { today: number; limit: Limit; month: number; monthLimit: Limit };
  /** until when they have Pro, in ms */
  pro: number | null;
  /** until when their free trial goes or went, in ms; null: they never had one */
  trial: number | null;
  /** it is over, and they have to pay to go on */
  past: boolean;
  /** how many days one is given at a time */
  trialDays: number;
  /** how many credits they have left */
  credits: number;
  /** when the next day of counting begins */
  resets: number;
  log: { at: number; what: string; admin: string | null }[];
}

export type JobName = "scan" | "firefox" | "deploy" | "backup";
/** One run of a scheduled job. how: schedule, workflow_dispatch (by hand) or push. */
export interface AdminRun { id: string; job: JobName; started: number; ended: number; how: string; ok: boolean; said: string | null; facts: import("./runs").RunFacts }
/** One part of a scan, with what it usually takes. */
export interface AdminStep { id: "check" | "list" | "details" | "terms" | "judge" | "reread" | "repo" | "d1" | "health"; start: number; end: number; usual: number | null; slow: boolean }
export interface AdminScan { run: AdminRun; steps: AdminStep[] }
/** How old one kind of data is. day: null when there is none yet; behind: days behind what should be there by now; failed: why the last run did not work; newer: a scan ended after the site was last updated. */
export interface AdminFresh { id: "list" | "details" | "firefox" | "site" | "backup"; job: JobName; day: string | null; at: number | null; behind: number | null; facts: import("./runs").RunFacts; failed: string | null; newer?: boolean }
/** /api/admin/pipeline. canRun: the Worker has a key to start jobs. */
export interface AdminPipeline { now: number; fresh: AdminFresh[]; scans: AdminScan[]; days: { day: string; new: number; gone: number }[]; runs: AdminRun[]; canRun: boolean }

export type MonitorRange = "24h" | "7d" | "30d";
/**
 * /api/admin/monitor. step: ms between two points. since: when counting began. oneLimited: how many of the limited requests came from
 * one person. db: the mean query and what 99 in 100 stay under, in ms. store: how often the store asked us to wait in the last hours.
 */
export interface AdminMonitor {
  now: number; range: MonitorRange; step: number; since: number | null;
  points: { at: number; requests: number; errors: number; limited: number; db: number }[];
  requests: number; errors: number; limited: number; oneLimited: number; db: { ms: number; slow: number | null } | null; store: number;
  faults: { path: string; message: string; n: number; last: number }[];
  quotas: { id: "size" | "mail" | "rows" | "requests"; used: number; of: number }[];
}

export type Feature = "today" | "terms" | "reports" | "record" | "replay" | "check" | "term" | "extension" | "compare" | "mine" | "listing" | "names" | "search" | "lists" | "publisher" | "ports" | "sites" | "here" | "beside" | "signals" | "following" | "feed" | "weekly" | "download" | "mcp";
/** /api/admin/usage (usage.ts): how often each feature was used, and each MCP tool. step: ms between two points. ready: false when the counts could not be read. */
export interface AdminUsage { now: number; range: MonitorRange; step: number; from: number; ready: boolean; features: { id: Feature; n: number; points: number[] }[]; tools: { name: string; n: number }[] }

/** What visits can be narrowed to: the page opened, the site they came from, and so on. "direct" as a source: opened directly, or not known. */
export type VisitBy = "page" | "source" | "country" | "device" | "browser" | "system";
export type VisitFilter = Partial<Record<VisitBy, string>>;
export type VisitList = "pages" | "entries" | "sources" | "countries" | "devices" | "browsers" | "systems";
/** /api/admin/visits (visits.ts): visits and page views from Web Analytics. was: the same for the period before. online: about how many were here in the last 5 minutes. points: visits, seen: views. pages are counted in views, the other lists in visits; a name is "" when unknown. entries: the pages visits began on. */
export interface AdminVisits extends Record<VisitList, { name: string; n: number }[]> {
  now: number; range: MonitorRange; step: number; from: number; state: "ok" | "off" | "failed";
  visits: number; views: number; was: { visits: number; views: number }; online: number; points: number[]; seen: number[];
}

/** /api/admin/limits. at: when the settings were saved, null when they never were. days, used: of the last days, how many times somebody used a feature n times in one day, as [n, times]. rows: the most rows one of them was given in a day. live: store pages read today. codes: login codes asked for in the last 24 hours. seconds: how long until the settings hold everywhere. */
export interface AdminLimits { rules: Rules; at: number | null; days: number; most: number; holds: Holds; mostHeld: number; caps: Caps; rows: { visitor: number; member: number; network: number }; live: number; codes: number; resets: number; seconds: number; used: Record<Feature, { visitor: [number, number][]; member: [number, number][] }> }

/** The conditions of Port gaps (portset.ts). firefox: a term is open there when its biggest Chrome extension has chromeUsers and none there has otherUsers. chrome: which Firefox extensions pass for missing there; alike in percent. */
export interface PortSet {
  firefox: { chromeUsers: number; otherUsers: number };
  chrome: { users: number; sameUsers: number; alikeUsers: number; alike: number; blocking: boolean; words: string[]; skip: string[] };
}
/** How long the lists are. null: nothing compared yet. */
export interface PortCounts { firefox: number | null; chrome: number | null }
/** /api/admin/ports. at: when the conditions were saved, null when they never were. first: the ones to begin with. floor: the lowest that can be set. */
export interface AdminPorts { set: PortSet; at: number | null; first: PortSet; floor: { users: number; chrome: number; alike: number }; most: number; counts: PortCounts; seconds: number }

/** What the name check goes by (nameset.ts). words: how many may differ in a near name, users: how many a near one has at least, brands: as their owners write them. */
export interface NameSet { words: number; users: number; brands: string[] }
/** /api/admin/names, as AdminPorts. top: the highest that can be set. */
export interface AdminNames { set: NameSet; at: number | null; first: NameSet; floor: { words: number; users: number }; top: { words: number; users: number }; seconds: number }
/** What the listing check goes by (listset.ts); the numbers are explained at LISTING in config.ts. off: rules of draft.ts that are not looked at. */
export interface ListSet { others: number; enough: number; every: number; few: number; repeats: number; slow: string[]; slowHosts: string[]; off: string[] }
/** /api/admin/listing, as AdminNames. */
export interface AdminListing { set: ListSet; at: number | null; first: ListSet; floor: ListNumbers; top: ListNumbers; seconds: number }
export type ListNumbers = Pick<ListSet, "others" | "enough" | "every" | "few" | "repeats">;
/** What counts as a lookalike (alikeset.ts); the numbers are explained at ALIKE in config.ts. */
export interface AlikeSet { on: boolean; days: number; words: number; alike: number; common: number; alikeCommon: number }
/** /api/admin/alike, as AdminNames. count: extensions on people's lists, those with a new one like them, and how many such there are; null: the new ones are not listed yet. */
export interface AdminAlike { set: AlikeSet; at: number | null; first: AlikeSet; floor: Omit<AlikeSet, "on">; top: Omit<AlikeSet, "on">; count: { own: number; with: number; hits: number } | null; seconds: number }
/** When an extension has few ratings for its users (fewset.ts); the numbers are explained at FEW in config.ts. */
export interface FewSet { on: boolean; users: number; share: number; others: number }
/** /api/admin/few, as AdminNames. count: extensions of the store that have; null: nothing is counted yet. */
export interface AdminFew { set: FewSet; at: number | null; first: FewSet; floor: Omit<FewSet, "on">; top: Omit<FewSet, "on">; count: number | null; seconds: number }
/** How often the scan reads an extension again (rereadset.ts); the numbers are explained at REFRESH in config.ts. */
export interface RereadSet { on: boolean; young: number; youngEvery: number; mid: number; midEvery: number; every: number; max: number }
/** /api/admin/reread, as AdminNames. ages: null before the build has counted them. last: the last scan's, null when not known. minutes: the most it may take. */
export interface AdminReread { set: RereadSet; at: number | null; first: RereadSet; floor: Omit<RereadSet, "on">; top: Omit<RereadSet, "on">; ages: Ages | null; last: { pages: number; minutes: number } | null; minutes: number; seconds: number }
/** What the list of websites goes by (siteset.ts); the numbers are explained at SITES in config.ts. wide is used by the daily count, the others at the next look. */
export interface SiteSet { users: number; most: number; ready: number; stale: number; grow: number; wide: number; skip: string[] }
type SiteNumbers = Omit<SiteSet, "skip">;
/** /api/admin/sites, as AdminNames. count: how long Few extensions would be. read, store: extensions whose sites are known, of all; null: nothing is counted yet. */
export interface AdminSites { set: SiteSet; at: number | null; first: SiteSet; floor: SiteNumbers; top: SiteNumbers; count: number | null; read: number; store: number; seconds: number }
/** An extension with the name or one near it. id: in Mozilla's store the last part of its address. n: how many words it is apart. */
export interface NameHit { store: "chrome" | "firefox"; id: string; name: string; users: number | null; how: "same" | "letter" | "word" | "words"; n: number }
/** ok: the name says that it works with the brand. better: the name with the brand at its end, where that helps. */
export interface NameBrand { brand: string; ok: boolean; better: string | null }
/** POST /api/name (naming.ts). most: users of the biggest one with the same name, null when nobody has it. firefox: its names are read. rows: the first ones only. */
export interface NameAnswer { name: string; letters: number; max: number; day: string; firefox: boolean; same: number; near: number; most: number | null; rows: NameHit[]; brands: NameBrand[]; set: { words: number; users: number } }

/** /api/admin/home. today: the runs since midnight in Tokyo. waiting: how many things each page has to look at. people.week, people.token: who used the site, or a token, in the last 7 days. */
export interface AdminHome {
  now: number; day: string; fresh: AdminFresh[]; today: AdminRun[];
  site: { requests: number; errors: number; failing: boolean; full: AdminMonitor["quotas"] };
  people: { all: number; odd: number; week: number; token: number; days: { day: string; n: number }[] };
  waiting: { pipeline: number; monitor: number; users: number; requests: number; wins: number; sponsors: number; pro: number };
}

/** What a publisher asks for with the form (requests.ts). */
export type RequestKind = "remove" | "correct";
export type RequestState = "open" | "removed" | "corrected" | "declined";
/** GET /api/request: may the form be used, and what it promises. */
export interface RequestForm { open: boolean; days: number; words: number }
/** The answer to a request sent: did the mail that confirms the address go out? */
export interface RequestSent { name: string; mailed: boolean }
/** confirmed: when the address was proven to be the sender's. replied: the reply went out by mail. */
export interface AdminRequest {
  id: string; at: number; kind: RequestKind; item: string; name: string; email: string; lang: "en" | "zh"; words: string; confirmed: number | null;
  state: RequestState; done: number | null; reply: string | null; replied: boolean;
}
/** /api/admin/requests: the open ones, the oldest first, then the handled ones, the newest first. */
export interface AdminRequests { now: number; days: number; undoDays: number; list: AdminRequest[] }
/** What a change on that page answers. error: why the reply did not go out. */
export interface AdminRequestDone { request: AdminRequest; error: string | null }

// ---------------------------------------------------------------- wins (wins.ts)

/** One on the page. found: the first day the scan checked the term. said: its call up to the launch, null when the term came later. history: oldest first. gone: the day it left the store. words, by, site: the author's, "" when not given. */
export interface WinShown {
  id: string; name: string; term: string; found: string; said: { call: string; day: string } | null; launched: string | null;
  words: string; by: string; site: string; history: { day: string; users: number }[]; latest: { day: string; users: number } | null; gone: string | null;
}
/** GET /api/wins. open: people can send theirs in. */
export interface WinsPage { open: boolean; list: WinShown[]; own: OwnExtension | null }
/** The extension of this site (config.OWN_EXTENSION), null until the store has it. */
export interface OwnExtension { id: string; name: string; users: number | null }
export type WinState = "open" | "shown" | "declined";
export interface MyWin { id: string; at: number; item: string; name: string; term: string; state: WinState; reply: string | null }
/** GET /api/account/wins, and the answer to every change there. */
export interface MyWins { list: MyWin[] }
export interface AdminWin extends MyWin { found: string; said: string | null; saidDay: string | null; words: string; by: string; site: string; proof: string; lang: Tongue; done: number | null; replied: boolean; email: string; launched: string | null; users: number | null }
/** /api/admin/wins: the ones that wait first. */
export interface AdminWins { list: AdminWin[] }
/** error: why the mail to the author did not go out. */
export interface AdminWinDone extends AdminWins { error: string | null }

/** A mail to people with an account (mailing.ts), as it is written. must: it also goes to those who turned these mails off. */
export interface Words { subject: string; body: string }
/** In both languages, or in one with the other left empty: mail.ts wordsFor() says which one a person gets. */
export type Versions = Record<Tongue, Words>;
export interface MailDraft extends Versions { must: boolean }
/** at: when it was last saved, 0 for one that is as it came. */
export interface MailTemplate extends Versions { id: string; name: string; at: number }
/** off: they turned these mails off. */
export interface MailPerson { id: string; email: string; name: string; off: boolean; lang: Tongue | null }
/** One that is being written (draft) or was sent. to: how many people it is for. sent: how many it reached; unsure: cut off half way, it may have gone out; off: left out because they turned these mails off; wait: still to be sent. */
export interface AdminMailing extends MailDraft { id: string; at: number; draft: boolean; to: number; sent: number; failed: number; unsure: number; off: number; wait: number }
/** /api/admin/mail: the drafts first, then the sent ones. testTo: where a test goes; empty when no address is set. perDay: how many may go out in 24 hours, room: how many of them are left. */
export interface AdminMail { templates: MailTemplate[]; mailings: AdminMailing[]; testTo: string[]; most: number; perDay: number; room: number }
/** every: days between two scheduled mails. next: the day of the next one, in Tokyo. */
export interface MailTimes { every: number; next: string }
/** When scheduled mails go out. first: the day of one, the others follow every so many days. hour: in Tokyo. */
export interface MailPlan { every: number; first: string; hour: number }
/** Who a scheduled mail says it is from: a name and a postal address, as the law asks. */
export interface WeeklySender { name: string; address: string }
/** /api/admin/mail-weekly. running: the feature is not stopped. key: Resend's key is there. on: people who have it. sent: of them, in the last 7 days. failed: whose last one did not go out. plan.first: the day of the next one. today: in Tokyo. wait: who the latest one has not reached yet. slower: who turned it on when it came less often and keeps that. perDay, room: how many people it can reach in a day, and one of them in all its days. trial: this is staging, where a button sends it at once. email: where a sample goes. */
export interface AdminWeekly { running: boolean; key: boolean; sender: WeeklySender | null; on: number; sent: number; failed: number; plan: MailPlan; today: string; most: number; wait: number; slower: number; perDay: number; room: number; trial: boolean; email: string }
/** /api/admin/mail-one: with whoever it did not reach, and why; people: whom a draft is for. */
export interface AdminMailingPage extends AdminMailing { missed: { email: string; state: "failed" | "unsure" | "off"; error: string | null }[]; people: MailPerson[] }
/** The answer to one step of the sending. error: why it stopped for now. */
export interface MailStep { mailing: AdminMailing; error: string | null }

// ---------------------------------------------------------------- the free trial (trial.ts)

/**
 * on: a new account has the limits of Pro for its first `days` days. after: what it has once they are over, and what a new account has while
 * none is given. "pay": only what everybody has without a login, and the rest with Pro; "free": the uses of a free account.
 */
export interface TrialSet { on: boolean; days: number; after: "pay" | "free" }
/** What the pages for people without Pro say of it. days: how long a new account has the limits of Pro, null: not at all. pay: after that it takes Pro. */
export interface TrialSaid { days: number | null; pay: boolean }
/** /api/admin/free. running, over: accounts in their trial and past it. without: accounts that never had one, administrators left out. most: the most days that can be given. */
export interface AdminFree { set: TrialSet; at: number | null; first: TrialSet; most: number; running: number; over: number; without: number; seconds: number }

// ---------------------------------------------------------------- Pro (pro.ts)

/** What an order was for. Single days are sold until credits are open to everybody (CreditPack.on). Whoever has one can still use it after that. */
export type ProPlan = "day" | "month" | "year";
/** What the administrator sets, for the payment in yuan and (sub) for the card in US dollars: a subscription, or a day, 30 days or a year paid once. credits: the price of one pack of them (pack.size). on: anybody with a login can buy it; until then only an administrator. The prices are whole yuan and dollars. off: what is not sold, to nobody; not there when all is. */
export interface ProPrices { credits: number; day: number; month: number; year: number; off?: ProSold[] }
export type ProSold = "credits" | ProPlan;
/** on: credits are open to everybody, in place of single days of Pro; until then only an administrator can see and buy them. They are sold in packs of `size`, up to `most` at a time. days: how long those bought from now on last. costs: what one use of a feature takes; 0: credits do not pay for it. */
export interface CreditPack { on: boolean; size: number; most: number; days: number; costs: Record<Feature, number> }
export interface ProSale extends ProPrices { on: boolean; sub: ProPrices & { on: boolean }; pack: CreditPack }
/** What one person can buy now; null: not this way. off also names what this person is not offered: credits before they are open, single days after that. open: everybody can. */
export interface ProOffer { once: (ProPrices & { open: boolean }) | null; sub: (ProPrices & { open: boolean }) | null; pack: CreditPack }
export type ProSubPlan = "month" | "year";
export type ProSubState = "open" | "active" | "late" | "ended" | "asked" | "refunded" | "lapsed";
/** A subscription that was paid. price: US dollars. until: up to when it is paid, in ms. renews: it goes on after that. back: until when the money can be asked back, null when it cannot. used: it is not too late, but Pro was used past the free limits. */
export interface ProSub { id: string; plan: ProSubPlan; price: number; paid: number; until: number | null; state: ProSubState; renews: boolean; back: number | null; used: boolean }
export interface AdminProSub { id: string; email: string | null; plan: ProSubPlan; price: number; state: ProSubState; paid: number; until: number | null; renews: boolean; stripe: string | null }
export type ProState = "open" | "paid" | "asked" | "refunded" | "lapsed";
/** What an order was paid in. */
export type ProCurrency = "cny" | "usd";
/** One order that was paid. price: yuan, or US dollars. starts, ends: the days it gives, in ms; null once the money goes back. back: until when it can be asked back, null when it cannot. used: it is not too late, but Pro was used past the free limits. start: by when a single day can be started, null when it cannot or was. */
export interface ProOrder { id: string; plan: ProPlan; price: number; currency: ProCurrency; paid: number; starts: number | null; ends: number | null; state: ProState; back: number | null; used: boolean; start: number | null }
/** GET /api/account/pro, and the answer to a change there. offer: null while it cannot be bought. */
export interface ProPage { /** the plans that hide sponsors; null while there are none to hide */ hides: SponsorPlan[] | null; until: number | null; offer: ProOffer | null; orders: ProOrder[]; subs: ProSub[]; credits: { left: number; orders: CreditOrder[] } }
/** An order of credits that was paid. left: how many are not spent. ends: when those are gone, in ms. back: until when the money can be asked back, null when it cannot. */
export interface CreditOrder { id: string; credits: number; left: number; price: number; currency: ProCurrency; paid: number; ends: number; state: ProState; back: number | null }
export interface AdminCreditOrder extends Omit<CreditOrder, "back"> { email: string | null; stripe: string | null }
export interface AdminProOrder { id: string; at: number; email: string | null; plan: ProPlan; price: number; currency: ProCurrency; state: ProState; paid: number | null; asked: number | null; stripe: string | null }
/** /api/admin/pro. keys: what the Worker has of Stripe's; live: false for keys of its test mode. active: how many people have Pro now. */
export interface AdminPro { now: number; sale: ProSale; keys: { secret: boolean; hook: boolean; live: boolean }; active: number; orders: AdminProOrder[]; subs: AdminProSub[]; credits: AdminCreditOrder[] }

// ---------------------------------------------------------------- sponsors (sponsors.ts, places.ts)

/** The first row of the extension tables, the foot of the rail, the end of a blog post. */
export type SponsorPlace = "table" | "rail" | "blog" | "github";
/** What an account can have: neither a trial nor Pro, the trial, or one of the lengths of Pro. */
export type SponsorPlan = "free" | "trial" | ProPlan;
/** What the administrator sets. hides: who sees no sponsors on the site. on: the pages for sponsors are open and sponsors are shown; until then only an administrator sees any of it. Each place is open or paused on its own. all: the three on the site together. mail: the scheduled mail, an issue; not sold yet. */
export interface SponsorPrices { on: boolean; places: Record<SponsorPlace, { price: number; open: boolean }>; all: { price: number; open: boolean }; mail: number; hides: SponsorPlan[] }
/** Days a place is taken, both included. */
export interface SponsorTaken { place: SponsorPlace; start: string; ends: string }
/** logo: the address of the picture. zh: the line for people who read Chinese, "" when there is none. */
export interface SponsorWords { name: string; line: string; zh: string; url: string; logo: string }
/** GET /api/sponsor: what to show where. Empty for whoever has a plan that hides them. */
export interface SponsorsNow { shown: Partial<Record<SponsorPlace, SponsorWords & { id: string }>> }
/** GET /api/sponsor/form. visits: to the site in the last 30 days, null when not known. trial: still closed to others. */
export interface SponsorForm { prices: SponsorPrices; today: string; first: string; last: string; taken: SponsorTaken[]; visits: number | null; trial: boolean }
/**
 * open: waits for our answer. ask: we asked for a change. approved: waits for the payment. paid: shown from start to ends.
 * lapsed: not paid or not changed in time. cancelled: by the sponsor. stopped: taken down.
 */
export type SponsorState = "open" | "ask" | "approved" | "paid" | "declined" | "lapsed" | "cancelled" | "stopped";
export type SponsorStep = "asked" | "change-asked" | "edited" | "approved" | "paid" | "declined" | "lapsed" | "cancelled" | "stopped" | "refund-asked" | "refunded" | "words-sent" | "words-ok" | "words-no" | "longer";
export interface Sponsorship extends SponsorWords {
  id: string; at: number; places: SponsorPlace[]; start: string; ends: string; price: number; note: string; state: SponsorState;
  /** when it came into that state */
  since: number; next: SponsorWords | null; due: number | null; pay: string | null; receipt: string | null; said: string | null; refund: "asked" | "done" | null;
  counts: { day: string; place: SponsorPlace; views: number; clicks: number }[];
  log: { at: number; what: SponsorStep }[];
}
/** GET /api/sponsor/mine, and the answer to every change there. */
export interface MySponsorships { today: string; list: Sponsorship[]; wish: boolean }
export interface AdminSponsorship extends Sponsorship { email: string; lang: Tongue; account: boolean }
/** /api/admin/sponsors. The ones to look at first. wishes: how many people want to hear of the scheduled mail. */
export interface AdminSponsors { now: number; today: string; prices: SponsorPrices; list: AdminSponsorship[]; wishes: number }
/** What a change there answers. error: why the mail to the sponsor did not go out. */
export interface AdminSponsorDone { page: AdminSponsors; id: string; error: string | null }
/** Does the link open, and where does it end? */
export interface SponsorLink { opens: boolean; status: number; host: string }
