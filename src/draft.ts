/**
 * What a draft is checked by before it goes to the Chrome Web Store: its manifest.json and the description written for the store page.
 * All of it is worked out in the browser: this file has no DOM, no database and sends nothing. The rules were read on Google's own pages, in
 * SOURCES with the day; read them again when they change, and move the day. Passing them all does not mean that the review passes.
 * Chinese for every sentence is in web/shell/zh.ts (test/draft.test.ts looks for it). An administrator can leave a rule out, and sets
 * the numbers and the permissions that make a review longer (listset.ts).
 */
import { siteAccess } from "../web/lib/perms";
import { LISTING } from "./config";
import { readJson, withoutComments, type Fault, type JsonText, type Range, type Spot } from "./json";
import type { ListSet } from "./me";
import type { Side } from "./notes";

const DOCS = "https://developer.chrome.com/docs/";
const SOURCES = {
  manifest: ["Manifest keys", `${DOCS}extensions/reference/manifest`, "2026-12-23"],
  prepare: ["Before the upload", `${DOCS}webstore/prepare`, "2026-12-23"],
  version: ["Version numbers", `${DOCS}extensions/mv3/manifest/version`, "2026-12-25"],
  summary: ["The summary", `${DOCS}extensions/reference/manifest/description`, "2026-12-23"],
  icons: ["Icons", `${DOCS}extensions/reference/manifest/icons`, "2026-12-22"],
  i18n: ["Translations", `${DOCS}extensions/reference/api/i18n`, "2026-12-24"],
  move: ["Moving to Manifest V3", `${DOCS}extensions/develop/migrate/manifest`, "2026-11-30"],
  patterns: ["Site patterns", `${DOCS}extensions/develop/concepts/match-patterns`, "2026-12-24"],
  security: ["Content security policy", `${DOCS}extensions/develop/migrate/improve-security`, "2026-12-24"],
  permissions: ["Chrome's permissions", `${DOCS}extensions/reference/permissions-list`, "2026-12-25"],
  blocking: ["Blocking requests", `${DOCS}extensions/develop/migrate/blocking-web-requests`, "2026-12-24"],
  refused: ["Why the store refuses", `${DOCS}webstore/troubleshooting`, "2026-12-24"],
  review: ["The review", `${DOCS}webstore/review-process`, "2026-12-24"],
  policies: ["Program policies", `${DOCS}webstore/program-policies/policies`, "2026-12-24"],
  listing: ["Listing requirements", `${DOCS}webstore/program-policies/listing-requirements`, "2026-12-24"],
} satisfies Record<string, [label: string, url: string, read: string]>;

/** what: the rule in a few words, for the administrator. fix: Chrome or the store does not take it. look: it may be right, and is worth a second thought. */
interface Rule { what: string; state: "fix" | "look"; source: keyof typeof SOURCES }
export const RULES = {
  comments: { what: "Comments in the manifest", state: "fix", source: "prepare" },
  version3: { what: "Manifest V3", state: "fix", source: "move" },
  old: { what: "Keys of Manifest V2", state: "fix", source: "move" },
  noName: { what: "A name", state: "fix", source: "manifest" },
  nameLong: { what: "Length of the name", state: "fix", source: "manifest" },
  shortName: { what: "Length of the short name", state: "fix", source: "manifest" },
  version: { what: "Version number", state: "fix", source: "version" },
  noSummary: { what: "A summary", state: "fix", source: "manifest" },
  summaryLong: { what: "Length of the summary", state: "fix", source: "summary" },
  html: { what: "HTML in the summary", state: "fix", source: "summary" },
  locale: { what: "Default language of translations", state: "fix", source: "i18n" },
  icon: { what: "Icon of 128 × 128", state: "fix", source: "icons" },
  iconType: { what: "File type of icons", state: "fix", source: "icons" },
  misplaced: { what: "Sites listed as permissions", state: "fix", source: "move" },
  pattern: { what: "Site patterns", state: "fix", source: "patterns" },
  policy: { what: "Content security policy", state: "fix", source: "security" },
  unknown: { what: "Permissions Chrome does not list", state: "look", source: "permissions" },
  blocking: { what: "webRequestBlocking", state: "look", source: "blocking" },
  needless: { what: "Permissions that add nothing", state: "look", source: "refused" },
  everySite: { what: "Access to every site", state: "look", source: "review" },
  slow: { what: "Permissions that make the review longer", state: "look", source: "review" },
  privacy: { what: "Permissions to personal data", state: "look", source: "policies" },
  repeats: { what: "Repeated words", state: "look", source: "listing" },
} satisfies Record<string, Rule>;
export type RuleId = keyof typeof RULES;
export const RULE_IDS = Object.keys(RULES) as RuleId[];
export const sourceOf = (id: RuleId) => SOURCES[RULES[id].source];

/** list: what it is about, by name; to: what to write in its place. n of most: a length and its limit. at: where it stands in the manifest, nowhere for what is missing. */
export interface Finding { id: RuleId; list?: { name: string; to?: string; n?: number }[]; n?: number; most?: number; at?: Range[] }
/** side: the draft as the comparison sees it. more: the name or the summary is a message the page has not been given. */
export interface Draft { findings: Finding[]; looked: number; side: Side; more: boolean }
/** One of the files is not JSON, and where it stops being it. */
export class DraftError extends Error { constructor(public file: "manifest" | "messages", public fault: Fault) { super("not JSON"); } }

/** Every permission on Chrome's list and in its published types, and what it has for ChromeOS alone. */
const KNOWN = new Set((`accessibilityFeatures.modify accessibilityFeatures.read activeTab alarms audio background bookmarks browsingData certificateProvider clipboardRead clipboardWrite contentSettings contextMenus cookies debugger declarativeContent
  declarativeNetRequest declarativeNetRequestFeedback declarativeNetRequestWithHostAccess declarativeWebRequest desktopCapture dns documentScan downloads downloads.open downloads.shelf downloads.ui enterprise.deviceAttributes enterprise.hardwarePlatform
  enterprise.login enterprise.networkingAttributes enterprise.platformKeys experimental favicon fileBrowserHandler fileSystemProvider fontSettings gcm geolocation history identity identity.email idle input input.ime loginState management nativeMessaging notifications offscreen
  pageCapture platformKeys power printerProvider printing printingMetrics privacy processes proxy publicSuffix readingList runtime scripting search sessions sidePanel storage system.cpu system.display system.memory system.network system.storage systemLog tabCapture
  tabGroups tabs topSites tts ttsEngine unlimitedStorage userScripts vpnProvider wallpaper webAuthenticationProxy webNavigation webRequest webRequestAuthProvider webRequestBlocking`).split(/\s+/));
/** Those that show what a person does, has or is. */
const PERSONAL = new Set("bookmarks clipboardRead cookies debugger desktopCapture downloads geolocation history identity identity.email pageCapture readingList sessions tabCapture tabs topSites webNavigation webRequest".split(" "));

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
/** A JSON object as a file has it. Chrome reads comments in it, the store may not. */
function read(file: DraftError["file"], text: string): JsonText & { json: Obj; comments: Range[] } {
  const r = readJson(text);
  if (r.fault) throw new DraftError(file, r.fault);
  return { ...r, json: JSON.parse(withoutComments(text, r.tokens)) as Obj, comments: r.tokens.filter((t) => t.kind === "comment") };
}

const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const isHost = (p: string) => p === "<all_urls>" || p.includes("://");
const letters = (s: string) => [...s].length;
const uniq = (a: string[]) => [...new Set(a)];
/** http, https or *, a host with its * in front, perhaps a port, and a path. A file has no host. */
const PATTERN = /^(<all_urls>|(\*|https?):\/\/(\*|(\*\.)?([^/*:[\]]+|\[[\da-f:.]+\]))(:(\d{1,5}|\*))?\/.*|file:\/\/\/.*)$/i;
const isVersion = (v: unknown) => typeof v === "string" && /^(0|[1-9]\d{0,4})(\.(0|[1-9]\d{0,4})){0,3}$/.test(v) && v.split(".").every((n) => Number(n) <= 65535) && /[1-9]/.test(v);

/** Words that say nothing about a page being stuffed with keywords. */
const PLAIN = new Set(("a an and any are as at be but by can do does for from get has have how if in into is it its more no not of on one only or our out so than that the their them then there these they this to up us use using was we what when " +
  "where which will with without you your all also just like extension chrome browser 的 了 和 是 在 你 我 可以 不 有 就 也 与 或 及 一个 这 会 能 到 把 用 使用 支持 进行 以及 它 您 他 被 从 让 等 对 为 并").split(" "));
/** The words used more often than `most`, the most used first. Any script: the browser knows where the words of Chinese or Japanese end. */
export function repeated(text: string, most: number): { name: string; n: number }[] {
  const n = new Map<string, number>();
  for (const { segment, isWordLike } of new Intl.Segmenter(undefined, { granularity: "word" }).segment(text.toLowerCase()))
    if (isWordLike && letters(segment) > 1 && !/^[\d.,]+$/.test(segment) && !PLAIN.has(segment)) n.set(segment, (n.get(segment) ?? 0) + 1);
  return [...n].filter(([, k]) => k > most).sort((a, b) => b[1] - a[1]).map(([name, k]) => ({ name, n: k }));
}

/** Where to look for what a rule found: the key itself, or the values below it that the finding names. */
const KEYS: Partial<Record<RuleId, string>> = { version3: "manifest_version", noName: "name", nameLong: "name", shortName: "short_name", version: "version", noSummary: "description", summaryLong: "description", html: "description", repeats: "description", icon: "icons" };
const ASKED = ["permissions", "optional_permissions"], SITES = ["permissions", "optional_permissions", "host_permissions", "optional_host_permissions", "content_scripts", "web_accessible_resources"];
const VALUES: Partial<Record<RuleId, string[]>> = { iconType: ["icons", "action"], misplaced: ASKED, pattern: SITES, unknown: ASKED, blocking: ASKED, needless: ASKED, slow: ASKED, privacy: ASKED };
/** The places of a finding in the manifest, in the order they stand there. */
function placesOf(f: Finding, spots: Spot[]): Range[] {
  const whole = (s: Spot): Range => ({ from: s.key?.from ?? s.from, to: s.box ? s.key?.to ?? s.from + 1 : s.to }), under = (keys: string[]) => spots.filter((s) => s.text !== null && keys.includes(s.path[0]!));
  if (f.id === "old") return spots.filter((s) => f.list!.some((x) => x.name === s.path.join("."))).map(whole);
  if (f.id === "everySite") return under(["permissions", "host_permissions", "content_scripts"]).filter((s) => isHost(s.text!) && siteAccess([s.text!]).all);
  if (f.id === "policy") return under(["content_security_policy"]).filter((s) => s.path[1] === "extension_pages").map(whole);
  const key = KEYS[f.id], keys = VALUES[f.id];
  if (key) return spots.filter((s) => s.path.length === 1 && s.path[0] === key).map(whole);
  return keys ? under(keys).filter((s) => (f.id === "blocking" ? s.text === "webRequestBlocking" : f.list?.some((x) => x.name === s.text))) : [];
}

const MESSAGE = /__MSG_([\w@]+)__/g;
/** Checks a draft. manifest, messages: the files as text; messages is the _locales one of the default language, "" when there is none. about: the description on the store page. */
export function checkDraft({ manifest, messages, about }: { manifest: string; messages: string; about: string }, set: Pick<ListSet, "repeats" | "slow" | "slowHosts" | "off">): Draft {
  const { json: m, comments, spots } = read("manifest", manifest), out: Finding[] = [], mv = m.manifest_version;
  const add = (id: RuleId, more: Omit<Finding, "id"> = {}) => { if (!set.off.includes(id)) out.push({ id, ...more }); };
  const names = (id: RuleId, list: string[]) => { if (list.length) add(id, { list: uniq(list).map((name) => ({ name })) }); };

  // names of messages are the same in capitals and small letters
  let said: Map<string, string> | null = null;
  if (messages.trim()) said = new Map(Object.entries(read("messages", messages).json).map(([k, v]) => [k.toLowerCase(), isObj(v) && typeof v.message === "string" ? v.message : ""]));
  let more = false;
  /** null: it is in a file the page has not got. */
  const text = (v: unknown): string | null => {
    if (typeof v !== "string") return "";
    let open = false;
    const s = v.replace(MESSAGE, (_, k: string) => said?.get(k.toLowerCase()) ?? ((open = true), ""));
    more ||= open;
    return open ? null : s.trim();
  };
  const name = text(m.name), summary = text(m.description), short = text(m.short_name);

  if (comments.length) add("comments");
  if (mv !== 3) add("version3", { n: mv === 2 ? 2 : 0 });
  if (name === "") add("noName");
  if (name && letters(name) > LISTING.nameMax) add("nameLong", { n: letters(name), most: LISTING.nameMax });
  if (short && letters(short) > LISTING.shortMax) add("shortName", { n: letters(short), most: LISTING.shortMax });
  if (!isVersion(m.version)) add("version", typeof m.version === "string" && m.version ? { list: [{ name: m.version.slice(0, 40) }] } : {});
  if (summary === "") add("noSummary");
  if (summary && letters(summary) > LISTING.summaryMax) add("summaryLong", { n: letters(summary), most: LISTING.summaryMax });
  if (summary && /<\/?[a-z][^<>]*>/i.test(summary)) add("html");
  if (/__MSG_/.test(JSON.stringify(m)) && typeof m.default_locale !== "string") add("locale");

  const icons = isObj(m.icons) ? m.icons : {}, action = isObj(m.action) ? m.action.default_icon : undefined;
  if (typeof icons["128"] !== "string") add("icon");
  names("iconType", [...Object.values(icons), ...(isObj(action) ? Object.values(action) : [action])].filter((x): x is string => typeof x === "string" && /\.(svg|webp)$/i.test(x)));

  const asked = strings(m.permissions), optional = strings(m.optional_permissions), perms = uniq(asked.filter((p) => !isHost(p))), either = uniq([...perms, ...optional.filter((p) => !isHost(p))]);
  const scripts = (Array.isArray(m.content_scripts) ? m.content_scripts : []).filter(isObj), open = (Array.isArray(m.web_accessible_resources) ? m.web_accessible_resources : []).filter(isObj);
  const hosts = uniq([...asked.filter(isHost), ...strings(m.host_permissions), ...scripts.flatMap((c) => strings(c.matches))]), late = [...optional.filter(isHost), ...strings(m.optional_host_permissions)];
  const all = siteAccess(hosts).all;
  if (mv === 3) {
    const bg = isObj(m.background) ? m.background : {}, old: NonNullable<Finding["list"]> = [];
    for (const k of ["browser_action", "page_action"]) if (k in m) old.push({ name: k, to: "action" });
    // beside a service worker they are for Firefox, and Chrome passes over them
    if (!bg.service_worker) for (const k of ["scripts", "page"]) if (k in bg) old.push({ name: `background.${k}`, to: "background.service_worker" });
    if ("persistent" in bg) old.push({ name: "background.persistent" });
    if (typeof m.content_security_policy === "string") old.push({ name: "content_security_policy", to: "content_security_policy.extension_pages" });
    if (strings(m.web_accessible_resources).length) old.push({ name: "web_accessible_resources", to: '[{ "resources": [], "matches": [] }]' });
    if (old.length) add("old", { list: old });
    names("misplaced", [...asked, ...optional].filter(isHost));
  }
  names("pattern", [...hosts, ...late, ...scripts.flatMap((c) => strings(c.exclude_matches)), ...open.flatMap((r) => strings(r.matches))].filter((p) => !PATTERN.test(p)));

  const csp = isObj(m.content_security_policy) ? m.content_security_policy.extension_pages : null;
  if (typeof csp === "string") names("policy", csp.split(";").map((d) => d.trim().split(/\s+/)).filter(([d]) => /^(script|object|worker)-src$/i.test(d ?? "")).flatMap(([, ...v]) => v.filter((x) => !/^'(self|none|wasm-unsafe-eval)'$/i.test(x))));

  names("unknown", either.filter((p) => !KNOWN.has(p)));
  if (mv === 3 && either.includes("webRequestBlocking")) add("blocking");
  const needless = [...(all ? perms.filter((p) => p === "activeTab" || p === "tabs").map((n) => ({ name: n, to: "every" })) : []), ...(perms.includes("cookies") && !hosts.length && !late.length ? [{ name: "cookies", to: "sites" }] : [])];
  if (needless.length) add("needless", { list: needless });
  if (all) add("everySite");
  names("slow", perms.filter((p) => set.slow.includes(p) || (hosts.length > 0 && set.slowHosts.includes(p))));
  const personal = perms.filter((p) => PERSONAL.has(p));
  if (personal.length || all) add("privacy", { list: personal.map((n) => ({ name: n })) });
  // a word is counted in one text at a time: the summary repeats what the description says
  const often = repeated(about.trim() || summary || "", set.repeats).slice(0, 8);
  if (often.length) add("repeats", { list: often, most: set.repeats });

  // the repeated words may be those of the description on the store page, which is another text
  for (const f of out) f.at = (f.id === "comments" ? comments : f.id === "repeats" && about.trim() ? [] : placesOf(f, spots)).map(({ from, to }) => ({ from, to }));

  const order = { fix: 0, look: 1 };
  return {
    findings: out.sort((a, b) => order[RULES[a.id].state] - order[RULES[b.id].state]), looked: RULE_IDS.filter((id) => !set.off.includes(id)).length, more,
    side: { name: name ?? "", summary: summary || null, langs: null, perms, hosts, mv: mv === 2 || mv === 3 ? mv : null, privacy: null, rating: null, ratings: null, updated: null },
  };
}

/** What a finding says, and why it matters. */
export function sayOf(f: Finding): [head: string, why: string] {
  switch (f.id) {
    case "comments": return ["The manifest has comments in it", "Take them out: the store may answer the upload with “Cannot parse the manifest”"];
    case "version3": return [f.n === 2 ? "It is built on Manifest V2" : "It does not say manifest_version 3", "The store takes only Manifest V3"];
    case "old": return ["Some keys are from Manifest V2", "Manifest V3 has others for them"];
    case "noName": return ["There is no name", "Chrome does not load an extension without one"];
    case "nameLong": return [`The name has ${f.n} characters`, `Chrome takes ${f.most} at most`];
    case "shortName": return [`The short name has ${f.n} characters`, `Chrome takes ${f.most} at most`];
    case "version": return [f.list ? "Chrome does not take this version number" : "There is no version number", "One to four whole numbers with dots between them, such as 1.0.2. Each is 65535 at most and has no 0 in front"];
    case "noSummary": return ["There is no summary", "It is the description in the manifest, and the store needs it"];
    case "summaryLong": return [`The summary has ${f.n} characters`, `Chrome takes ${f.most} at most`];
    case "html": return ["The summary has HTML in it", "It can only be plain text"];
    case "locale": return ["default_locale is missing", "The manifest takes words from the _locales folder, and then it is needed"];
    case "icon": return ["There is no icon of 128 × 128", "The store and the installation show it"];
    case "iconType": return ["Chrome does not take these icons", "SVG and WebP do not work. PNG is best"];
    case "misplaced": return ["Sites are listed as permissions", "In Manifest V3 they belong in host_permissions or optional_host_permissions"];
    case "pattern": return ["Chrome does not take these site patterns", "Write http, https or *, then the host, then a path, such as https://*.example.com/*. A * in the host can only stand in front"];
    case "policy": return ["The content security policy allows too much", "Pages of an extension can only run code from inside its package"];
    case "unknown": return ["Chrome does not list these permissions", "Look for a typing mistake"];
    case "blocking": return ["webRequestBlocking will not work for most people", "In Manifest V3 only extensions installed by a company's policy can use it. Others use declarativeNetRequest"];
    case "needless": return ["Some permissions add nothing", "The store refuses extensions that ask for more than they need"];
    case "everySite": return ["It asks for access to every site", "The review can take longer. Name the sites if there are only a few, or use activeTab if it works on a click"];
    case "slow": return ["Some permissions can make the review longer", "Keep them only if a feature uses them"];
    case "privacy": return ["It can see personal data", "If it handles any, the store needs a privacy policy"];
    case "repeats": return [`Some words come up more than ${f.most} times`, "The store counts unnatural repetition as keyword spam"];
  }
}
/** Beside one thing on a finding's list. */
export const besideOf = (id: RuleId, x: { to?: string; n?: number }): string | null =>
  id === "old" ? (x.to ? `Now ${x.to}` : "Leave it out") : id === "needless" ? (x.to === "every" ? "It already has access to every site" : "It works only on sites the extension has access to") : x.n ? `${x.n} times` : null;
