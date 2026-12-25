/** The panels' wording in English and Chinese, picked from the browser's language. The terms are the site's (web/shell/zh.ts). */
export type Lang = "en" | "zh";

export const langOf = (ui: string | undefined | null): Lang => (/^zh\b/i.test(ui ?? "") ? "zh" : "en");

export const num = (n: number, L: Lang) => Math.round(n).toLocaleString(L === "zh" ? "zh-CN" : "en-US");
export const days = (n: number, L: Lang) => (L === "zh" ? `${num(n, L)} 天` : `${num(n, L)} ${n === 1 ? "day" : "days"}`);
/** Under the check of the person's own extensions: how many had nothing to report, and how many were not compared. */
export const mineRest = (fine: number, elsewhere: number, L: Lang): string[] => (L === "zh"
  ? [fine ? `${num(fine, L)} 个没有问题` : "", elsewhere ? `${num(elsewhere, L)} 个不是从 Chrome 商店装的，没有比对` : ""]
  : [fine ? `${num(fine, L)} with nothing to report` : "", elsewhere ? `${num(elsewhere, L)} not from the Chrome Web Store, not compared` : ""]).filter(Boolean);

const EN = {
  brand: "Nichedawn",
  copied: "Copied",
  copyFailed: "Could not copy",
  sample: "Sample data",
  loading: "Loading",
  offline: "No network connection",
  error: "Nichedawn answered with an error",
  busyApi: "Too many requests. Try again in a minute",
  spent: "That was all for today. The next ones come tomorrow",
  spentFree: "That was all for today without an account",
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
  back: "Look up a website",
  site: "Extensions of a website",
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
};
type Words = typeof EN;
const ZH: Words = {
  brand: "Nichedawn",
  copied: "已复制",
  copyFailed: "复制失败",
  sample: "示例数据",
  loading: "读取中",
  offline: "没有网络连接",
  error: "Nichedawn 接口出错",
  busyApi: "请求太频繁，一分钟后再试",
  spent: "今天的次数用完了，明天恢复",
  spentFree: "今天不登录能看的次数用完了",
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
  back: "查网站",
  site: "网站上的插件",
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
  tries: "Try", toStore: "Or open an extension in the store", inStore: "Or open an extension here to see how it is doing",
  close: "Close", site: "Website", made: (n: number) => `${n === 1 ? "extension" : "extensions"} made for this website`, users: (n: string) => `${n} users`, parts: ["Biggest", "Next 4", "Others"],
  top: "Most used", chances: "Openings", news: "What's new", noChance: "No big one is old, rated low or gone", noNews: "Nothing new in 90 days", fresh: "Launched in the last 90 days", rising: "Growing fast",
  gone: (day: string) => `Left the store ${day}`, stale: (t: string) => `No update for ${t}`, low: (r: string, n: string) => `${r} from ${n} ratings`,
  notYet: "None found for this website yet", others: "Other websites", full: "See them all", fullItem: "Full page", read: (pc: string) => `${pc}% of the store read`, login: "Log in to see this",
  usersOf: "Users", created: "Launched", updated: "Updated", complaints: "What people complain about", readBad: "Open the reviews and copy the bad ones", sortBad: "Let your own AI sort them", open: "Reviews", copy: "Copy prompt",
};
const SITE_ZH: typeof SITE_EN = {
  tries: "试试", toStore: "或者在商店里打开一个插件", inStore: "或者点开一个插件，这里就显示它的情况",
  close: "关闭", site: "网站", made: () => "个插件为这个网站制作", users: (n) => `${n} 用户`, parts: ["最大", "第 2 到 5 名", "其余"],
  top: "用户最多", chances: "机会", news: "最近动静", noChance: "没有停更、低分或下架的大插件", noNews: "90 天内没有新动静", fresh: "90 天内上架", rising: "涨得快",
  gone: (day) => `${day} 下架`, stale: (t) => `${t}没更新`, low: (r, n) => `${r} 分，${n} 个评分`,
  notYet: "还没读到为这个网站制作的插件", others: "看别的网站", full: "看全部插件", fullItem: "看完整数据", read: (pc) => `已读全店 ${pc}%`, login: "登录后可以看",
  usersOf: "用户", created: "上架", updated: "更新", complaints: "用户在抱怨什么", readBad: "打开评论，复制差评", sortBad: "交给你自己的 AI 归纳", open: "看评论", copy: "复制提示词",
};
export const SITE_WORDS: Record<Lang, typeof SITE_EN> = { en: SITE_EN, zh: SITE_ZH };
