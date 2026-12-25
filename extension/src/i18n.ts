/**
 * The panel's wording in English and Chinese, picked from the browser's language. The terms are the
 * site's (web/shell/zh.ts): 关键词, 插件, 领头者, 早期分, 新出现/升温/拥挤/已被占/疑似刷量/沉寂, 现在做/观察/跳过.
 * Text the site writes (the openings of a brief) goes through the site's own zh().
 */
import type { Status } from "../../src/score";
import type { VerdictKind } from "../../src/types";
import { zh } from "../../web/shell/zh";

export type Lang = "en" | "zh";

export const langOf = (ui: string | undefined | null): Lang => (/^zh\b/i.test(ui ?? "") ? "zh" : "en");

const STATUS_ZH: Record<Status, string> = { New: "新出现", Heating: "升温", Crowded: "拥挤", Taken: "已被占", "Suspected spam": "疑似刷量", Dormant: "沉寂" };
const VERDICT: Record<Lang, Record<VerdictKind, string>> = {
  en: { GO: "Build now", WATCH: "Watch", SKIP: "Skip" },
  zh: { GO: "现在做", WATCH: "观察", SKIP: "跳过" },
};

export const statusLabel = (s: Status, L: Lang) => (L === "zh" ? STATUS_ZH[s] ?? s : s);
export const verdictLabel = (v: VerdictKind, L: Lang) => VERDICT[L][v] ?? v;
/** A sentence the site wrote, in the panel's language when the site has it. */
export const siteText = (s: string, L: Lang) => (L === "zh" ? zh(s) ?? s : s);

export const num = (n: number, L: Lang) => Math.round(n).toLocaleString(L === "zh" ? "zh-CN" : "en-US");
export const days = (n: number, L: Lang) => (L === "zh" ? `${num(n, L)} 天` : `${num(n, L)} ${n === 1 ? "day" : "days"}`);
export const users = (n: number, L: Lang) => (L === "zh" ? `${num(n, L)} 用户` : `${num(n, L)} ${n === 1 ? "user" : "users"}`);
export const windowLeft = (n: number, L: Lang) => (L === "zh" ? `约剩 ${days(n, L)}` : `${days(n, L)} left`);
export const termCount = (n: number, L: Lang) => (L === "zh" ? `${num(n, L)} 个` : `${num(n, L)} ${n === 1 ? "term" : "terms"}`);
/** Under the check of the person's own extensions: how many had nothing to report, and how many were not compared. */
export const mineRest = (fine: number, elsewhere: number, L: Lang): string[] => (L === "zh"
  ? [fine ? `${num(fine, L)} 个没有问题` : "", elsewhere ? `${num(elsewhere, L)} 个不是从 Chrome 商店装的，没有比对` : ""]
  : [fine ? `${num(fine, L)} with nothing to report` : "", elsewhere ? `${num(elsewhere, L)} not from the Chrome Web Store, not compared` : ""]).filter(Boolean);
export const pct = (p: number) => `${p > 0 ? "+" : ""}${Math.abs(p) >= 10 ? Math.round(p) : p.toFixed(1).replace(/\.0$/, "")}%`;

const EN = {
  brand: "Nichedawn",
  daysLeft: "Window",
  verdict: "Verdict",
  trend: "Users of new entrants",
  trendAria: "Trend and status by day",
  colTerm: "Term",
  colLeft: "Left",
  colAge: "Age",
  early: "Early score",
  age: "Term age",
  firstSeen: "since",
  entrants: "Entrants",
  entrantsSub: "in 120 days",
  leader: "Leader",
  perDay: "/day",
  noEntrant: "No entrant",
  rivals: "Extensions already in",
  launched: "launched",
  copyBrief: "Copy build brief",
  copied: "Copied",
  copyFailed: "Could not copy",
  fullTrend: "Full trend on Nichedawn",
  fromScan: "From the scan of",
  sample: "Sample data",
  fromLive: "Instant check on the store list of",
  partial: "Not every matching extension could be counted: a first look",
  busy: "The store was busy: numbers are the scan's older readings",
  noRecord: "No record yet",
  noRecordSub: "No daily scan has checked this term",
  liveCheck: "Check it now",
  unreadable: "Nichedawn reads English words only",
  loading: "Loading",
  offline: "No network connection",
  error: "Nichedawn answered with an error",
  busyApi: "Too many checks. Try again later",
  spent: "That was all for today. The next ones come tomorrow",
  stopped: "This is not available at the moment",
  retry: "Try again",
  connect: "Connect your account",
  connectWhy: "Nichedawn's data needs a login. A token from your account page connects this panel, once",
  connectOpen: "Open the account page, make a token and copy it",
  connectGo: "Account page",
  connectPaste: "Paste it here",
  connectBtn: "Connect",
  connectShape: "That is not a token. It starts with nd_",
  connectBad: "The site does not know this token. It may have been revoked",
  connectKept: "The token stays in this browser. You can revoke it on the account page",
  connected: "Connected to your account",
  disconnect: "Disconnect",
  today: "New terms today",
  todayNone: "The latest scan found no new term",
  search: "Check any term",
  searchHint: "Check a term",
  sites: "Extensions by website",
  back: "New terms today",
  closed: "Closed",
  mine: "My extensions",
  mineWhy: "See which of the extensions you installed are gone from the store or have had no update in over 2 years.",
  mineAsk: "Chrome will ask whether Nichedawn may manage your extensions. It only reads the list, compares it on this computer and then gives the permission back. The list is not sent anywhere.",
  mineGo: "Check them",
  mineNo: "Chrome did not give access, so nothing was read",
  mineFail: "Chrome could not read the list",
  missing: "Not found in the store",
  missingWhy: "Taken down, not public, or published after the list was made. The store page tells which",
  storePage: "Store page",
  old: "No update in over 2 years",
  off: "Off",
  mineFine: "Nothing to report",
  mineList: "Compared on this computer with the store list of",
  mineSent: "Your extensions were not sent anywhere. Update dates can be a month behind",
  users: "users",
  month: "in a month",
  week: "in a week",
  noTrend: "No trend until the number changes",
  usersTrend: "Users over time",
  turn: "Rating",
  sinceDay: (day: string) => `since ${day}`,
  created: "Launched",
  ago: (t: string) => `${t} ago`,
  place: "Place in category",
  placeOf: (n: string) => `of ${n}`,
  gone: "Left the store on",
  changes: "What it changed",
  kinds: { name: "Name", summary: "Summary", version: "Version", perms: "Permissions", hosts: "Websites", publisher: "Publisher" },
  similar: "Similar names in its category",
  stale: (t: string) => `No update for ${t}`,
  low: (r: string) => `Rated ${r}`,
  fullItem: "Full page",
  readOn: "Read on",
  notRead: "Not read yet",
  notReadSub: "The daily scan has not come to this extension",
  instruction: "Design and build a Chrome extension based on the information above.",
};
type Words = typeof EN;
const ZH: Words = {
  brand: "Nichedawn",
  daysLeft: "窗口期",
  verdict: "判定",
  trend: "新插件的用户",
  trendAria: "每天的走势和状态",
  colTerm: "关键词",
  colLeft: "剩余",
  colAge: "词龄",
  early: "早期分",
  age: "词龄",
  firstSeen: "首见",
  entrants: "进场者",
  entrantsSub: "120 天内上架",
  leader: "领头者",
  perDay: "/天",
  noEntrant: "还没有进场者",
  rivals: "已进场的插件",
  launched: "上架",
  copyBrief: "复制构建简报",
  copied: "已复制",
  copyFailed: "复制失败",
  fullTrend: "在 Nichedawn 看完整走势",
  fromScan: "数据来自扫描",
  sample: "示例数据",
  fromLive: "现场判定，商店名单日期",
  partial: "没能统计全部同名插件，先当初步判断",
  busy: "商店限流中，数字是扫描时的旧读数",
  noRecord: "还没有记录",
  noRecordSub: "每日扫描还没检查过这个词",
  liveCheck: "现场判定",
  unreadable: "Nichedawn 只看英文词",
  loading: "读取中",
  offline: "没有网络连接",
  error: "Nichedawn 接口出错",
  busyApi: "判定太频繁，稍后再试",
  spent: "今天的次数用完了，明天恢复",
  stopped: "这项功能暂时停用",
  retry: "重试",
  connect: "连上你的账号",
  connectWhy: "Nichedawn 的数据需要登录。用账号页的令牌连接一次就行",
  connectOpen: "打开账号页，新建一个令牌并复制",
  connectGo: "账号页",
  connectPaste: "粘贴到这里",
  connectBtn: "连接",
  connectShape: "这不是令牌，令牌以 nd_ 开头",
  connectBad: "网站不认识这个令牌，可能已被撤销",
  connectKept: "令牌只存在这个浏览器里，可以随时在账号页撤销",
  connected: "已连上你的账号",
  disconnect: "断开",
  today: "今日新词",
  todayNone: "最新一次扫描没有新词",
  search: "判定任意词",
  searchHint: "判定一个词",
  sites: "按网站看插件",
  back: "今日新词",
  closed: "已过",
  mine: "我装的插件",
  mineWhy: "看看你装的插件里，哪些已经不在商店，哪些超过 2 年没更新。",
  mineAsk: "Chrome 会问是否允许 Nichedawn 管理你的插件。这里只读取名单，在这台电脑上比对，读完就交还权限。名单不会发到任何地方。",
  mineGo: "开始检查",
  mineNo: "Chrome 没有给权限，什么都没读",
  mineFail: "Chrome 没能读出名单",
  missing: "商店里找不到",
  missingWhy: "已下架、未公开，或在名单生成之后才上架。打开商店页就知道是哪种",
  storePage: "商店页",
  old: "超过 2 年没更新",
  off: "已停用",
  mineFine: "没有要提醒的",
  mineList: "在这台电脑上比对，商店名单日期",
  mineSent: "没有把你的插件发到任何地方。更新日期最多可能晚一个月",
  users: "用户",
  month: "近一个月",
  week: "近一周",
  noTrend: "数字有变化后才有走势",
  usersTrend: "用户走势",
  turn: "评分变化",
  sinceDay: (day) => `从 ${day} 起`,
  created: "上架",
  ago: (t) => `${t}前`,
  place: "分类排名",
  placeOf: (n) => `共 ${n} 个`,
  gone: "已下架",
  changes: "改过什么",
  kinds: { name: "名称", summary: "简介", version: "版本", perms: "权限", hosts: "网站", publisher: "发布者" },
  similar: "同分类里名字相近的",
  stale: (t) => `${t}没更新`,
  low: (r) => `只有 ${r} 分`,
  fullItem: "看完整数据",
  readOn: "读取日期",
  notRead: "还没读到",
  notReadSub: "每日扫描还没读到这个插件",
  instruction: "请基于以上信息设计并实现一个 Chrome 插件。",
};
export const WORDS: Record<Lang, Words> = { en: EN, zh: ZH };

/** 1.2M, 340K: the same in both languages, as the store writes them. */
export const compact = (n: number) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);
/** Months, from two years on years. */
export const ago = (n: number, L: Lang) => {
  const years = n >= 730, v = Math.floor(n / (years ? 365 : 30.4));
  return L === "zh" ? `${v} ${years ? "年" : "个月"}` : `${v} ${years ? "year" : "month"}${v === 1 ? "" : "s"}`;
};

/** The panel over a web page (sitepanel.ts). */
const SITE_EN = {
  close: "Close", site: "Website", made: (n: number) => `${n === 1 ? "extension" : "extensions"} made for this website`, users: (n: string) => `${n} users`, parts: ["Biggest", "Next 4", "Others"],
  top: "Most used", chances: "Openings", news: "What's new", noChance: "No big one is old, rated low or gone", noNews: "Nothing new in 90 days", fresh: "Launched in the last 90 days", rising: "Growing fast",
  gone: (day: string) => `Left the store ${day}`, stale: (t: string) => `No update for ${t}`, low: (r: string, n: string) => `${r} from ${n} ratings`,
  notYet: "None found for this website yet", others: "Other websites", full: "See them all", fullItem: "Full page", read: (pc: string) => `${pc}% of the store read`, login: "Log in to see this",
  yours: "Yours", yoursAsk: (s: string) => `Which of your extensions can read ${s}?`, yoursWhy: "Compared on this computer. The list is not sent anywhere", yoursGo: "Show them", yoursNo: "Chrome did not give access, so nothing was read", yoursFail: "Chrome could not read the list",
  yoursHere: "This website by name", yoursAll: "Every website", yoursSome: "Some websites, Chrome does not say which", yoursNot: (n: string) => `${n} cannot`, yoursNone: "None of your extensions can read this website", yoursSet: "Change its access in Chrome",
  usersOf: "Users", created: "Launched", updated: "Updated", complaints: "What people complain about", readBad: "Open the reviews and copy the bad ones", sortBad: "Let your own AI sort them", open: "Reviews", copy: "Copy prompt",
};
const SITE_ZH: typeof SITE_EN = {
  close: "关闭", site: "网站", made: () => "个插件为这个网站制作", users: (n) => `${n} 用户`, parts: ["最大", "第 2 到 5 名", "其余"],
  top: "用户最多", chances: "机会", news: "最近动静", noChance: "没有停更、低分或下架的大插件", noNews: "90 天内没有新动静", fresh: "90 天内上架", rising: "涨得快",
  gone: (day) => `${day} 下架`, stale: (t) => `${t}没更新`, low: (r, n) => `${r} 分，${n} 个评分`,
  notYet: "还没读到为这个网站制作的插件", others: "看别的网站", full: "看全部插件", fullItem: "看完整数据", read: (pc) => `已读全店 ${pc}%`, login: "登录后可以看",
  yours: "我装的", yoursAsk: (s) => `你装的插件里，谁能读 ${s}？`, yoursWhy: "只在这台电脑上比对，名单不会发出去", yoursGo: "看一下", yoursNo: "Chrome 没有给权限，什么都没读", yoursFail: "Chrome 没能读出名单",
  yoursHere: "指定了这个网站", yoursAll: "能读所有网站", yoursSome: "能读一些网站，Chrome 没说是哪些", yoursNot: (n) => `其余 ${n} 个读不到`, yoursNone: "你装的插件都读不到这个网站", yoursSet: "在 Chrome 里改它的权限",
  usersOf: "用户", created: "上架", updated: "更新", complaints: "用户在抱怨什么", readBad: "打开评论，复制差评", sortBad: "交给你自己的 AI 归纳", open: "看评论", copy: "复制提示词",
};
export const SITE_WORDS: Record<Lang, typeof SITE_EN> = { en: SITE_EN, zh: SITE_ZH };
