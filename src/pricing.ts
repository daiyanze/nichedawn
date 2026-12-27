/**
 * What Pro costs and gives: a column for the free trial, or for a free account where that goes on, one for a single day of Pro and one for a month or a year, as far as they are sold (/app/admin/pro), and under them credits, on the landing page (landingPrices), and
 * a plain page with every limit and the terms of paying (/pricing, and /pricing/zh in Chinese) that reads without a script or a login:
 * Alipay and WeChat Pay ask for that of a site that takes their payments. The build writes the frames with a stand-in, and the
 * Worker puts the prices and limits of the moment into them, since both are changed on the admin pages. While Pro is not sold there is neither.
 * They show one way to pay at a time: by card in US dollars (prosub.ts) or in yuan (pro.ts). English begins with the first and Chinese with the second, and a link leads to the other.
 */
import { html, raw, type Raw } from "../lean/html";
import { FEATURE } from "../web/lib/features";
import { zh } from "../web/shell/zh";
import { page, TAG, type BlogLang } from "./blog";
import { APP, CONTACT, CREDITS, LIMITS, LIST, plansOf, PRO, sellsCredits } from "./config";
import { FEATURES } from "./features";
import { capsOf, holdsOf, isOff, setFor } from "./rules";
import type { Feature, Limit, ProOffer, ProPlan, Rules, SponsorPlan, TrialSaid } from "./me";

export const PRICING = "/pricing";
export const pricingPath = (lang: BlogLang) => (lang === "en" ? PRICING : `${PRICING}/${lang}`);
const STAND_IN = "<!--pricing-->";
/** The limits the columns name. The page has them all. */
const NAMED: Feature[] = ["check", "search", "lists", "download", "mcp"];

const CREDITS_EN = "Credits", CREDITS_ZH = "点数";
const WORDS = {
  en: {
    numbers: { free: "the numbers of a free account", pay: "the numbers under “Money back up to” above" }, title: "Pricing", lede: "A free account is for trying things out. Pro is for days when you work with the data", about: "What Nichedawn costs, and how many uses a day you get for it",
    pay: { lede: (days: number | null) => (days ? `Try all of it for ${days === 1 ? "a day" : `${days} days`}, free. After that you need Pro` : "Most of the site needs Pro"), name: "Free trial", note: (days: number) => (days === 1 ? "For the first day, then you need Pro" : `For the first ${days} days, then you need Pro`), start: "Start the free trial", none: "Without Pro", back: "Money back up to",
      trial: (days: number) => `A new account has the daily limits of Pro for its first ${days === 1 ? "day" : `${days} days`}. No card is needed, nothing is charged, and it ends by itself. ADSWhen you buy Pro during the trial it starts at once, and what you used in the trial does not count against your money back`,
      after: "Without Pro", left: (open: string) => `${open ? `You can still use what is open to everybody: ${open}. ` : ""}You can still log in, and your account, your lists and credits you bought stay` },
    swap: { usd: "Pay in US dollars by card", yuan: "Pay in yuan with Alipay or WeChat Pay" }, per: { month: "a month", year: "a year" }, all: "All limits and how paying works",
    names: { free: "Free", usd: { day: "Pro for 1 day", month: "Pro monthly", year: "Pro yearly" }, yuan: { day: "Pro for 1 day", month: `Pro for ${PRO.days.month} days`, year: "Pro for 1 year" } },
    length: "How long", lengths: { usd: { month: "Monthly", year: "Yearly" }, yuan: { month: `${PRO.days.month} days`, year: "1 year" } },
    trying: "For trying things out", first: (days: number) => (days === 1 ? "The limits of Pro on the first day" : `The limits of Pro for the first ${days} days`), trial: ["Free trial", (days: number) => `A new account has the daily limits of Pro for its first ${days === 1 ? "day" : `${days} days`}. No card is needed, nothing is charged, and it goes on as a free account by itself. ADSWhen you buy Pro during the trial it starts at once, and what you used in the trial does not count against your money back`] as const, renews: "Renews until you cancel", once: "Paid once, does not renew", start: "Create a free account", oneDay: "Paid once, 24 hours from its start", above: "The same limits as above", get: { usd: { day: "Buy 1 day", month: "Subscribe monthly", year: "Subscribe yearly" }, yuan: { day: "Buy 1 day", month: `Buy ${PRO.days.month} days`, year: "Buy 1 year" } },
    was: "12 single months:", now: "Yearly price:", less: "less than 12 single months", each: (price: string, saved: string) => `${price} a month, ${saved} saved a year`, times: (n: string) => `${n} a day`,
    what: "What you get", feature: "Uses a day", free: "Free account", pro: "Pro", none: "No limit", closed: "–",
    same: "Without a limit in both", termsShown: "Different terms the lists and pages show", rows: "Extensions the lists and pages show, all together", month: `The same in ${LIMITS.monthDays} days`, holds: "Extensions on My extensions", ads: "Sponsors on the site", shown: "Shown", hidden: "Hidden", some: (plans: string[]) => `Hidden with ${plans.join(" and ")}`, trialAds: { shown: "Sponsors stay on the site. ", hidden: "Sponsors are hidden during it. " },
    credits: { title: CREDITS_EN, fact: CREDITS_EN, back: `. Credits can be sent back within ${CREDITS.refundDays} days as long as none of that purchase was spent`, most: (checks: string | null, files: string | null) => (checks || files ? `. A day ends at ${[checks && `${checks} instant checks`, files && `${files} files`].filter(Boolean).join(" and ")}, credits or not` : ""), lede: "For days when the daily uses run out, with Pro or without it", unit: (n: string) => `${n} credits`, each: (price: string, n: string) => `${price} for ${n} credits`, choose: "How many credits", buy: "Buy credits", good: (days: number) => `Good for ${days} days, paid once`, per: (n: string) => `for ${n} credits`, then: (days: number) => `Used once a day's uses run out, good for ${days} days`, use: (n: number) => `${n} credit${n === 1 ? "" : "s"} a use`, takes: "One use takes", rest: "Everything else with a daily number", not: "Not covered" },
    single: { fact: "A single day", back: ". A single day can be sent back until you start it" }, money: "Money back",
    how: "Good to know",
    card: [
      ["Payment", "You pay by card, Apple Pay, Google Pay or Link on a page of Stripe, which can show the price in your own currency. Taxes are included"],
      ["Seller", "The seller on your receipt is Link, a company of Stripe. Your card statement says LINK.COM"],
      ["Renewal", "A subscription starts as soon as the payment is through, and renews itself. Cancel on the account page whenever you like: it then runs to the end of what you paid"],
      ["A single day", `A single day is paid once. You start it yourself on the account page, within ${PRO.startDays} days of paying, and it lasts 24 hours. After those ${PRO.startDays} days it is gone`],
      [CREDITS_EN, `Paid once, and used on their own when a day's uses of a feature are used up. They are good for DAYS days after you pay, and what is left then is gone. What gets no answer takes none. In the lists an account without Pro can also use them to read past its own numbers of the day, up to those of Pro`],
      ["Money back", `If you are not happy with a subscription, ask for your money back on the account page within ${PRO.refundDays} days of subscribing. You get all of it as long as no day went past NUMBERS, and Pro ends at once`],
      ["In China", "This way is not open to buyers in China. They can pay in yuan with Alipay or WeChat Pay"],
    ],
    facts: [
      ["Payment", "You pay in yuan with Alipay or WeChat Pay, on a page of Stripe. WeChat Pay shows a code to scan, so open it on a computer"],
      ["Start", `${PRO.days.month} days and a year start as soon as the payment is through. Nothing is sent to you: the higher limits are on your account`],
      ["A single day", `A single day is paid once. You start it yourself on the account page, within ${PRO.startDays} days of paying, and it lasts 24 hours. After those ${PRO.startDays} days it is gone`],
      [CREDITS_EN, `Paid once, and used on their own when a day's uses of a feature are used up. They are good for DAYS days after you pay, and what is left then is gone. What gets no answer takes none. In the lists an account without Pro can also use them to read past its own numbers of the day, up to those of Pro`],
      ["Renewal", "It does not renew itself. Buy again whenever you like, and the days are added to the end"],
      ["Money back", `If you are not happy with it, ask for your money back on the account page within ${PRO.refundDays} days. You get all of it as long as no day went past NUMBERS`],
    ],
    both: [["One use", `In every list a page of ${LIST.rows} rows is one use: opening the list, turning the page, another order, another filter. Going back to a page you saw within the hour takes none`], ["Counting", "The counts start again every day at 00:00 UTC"]], alike: ". A check made by an AI app counts as an instant check too",
    terms: "Terms of use", privacy: "Privacy policy", seller: "特定商取引法に基づく表記",
  },
  zh: {
    numbers: { free: "免费账号的次数", pay: "上表“可退款的上限”" }, title: "价格", lede: "免费账号用来体验，Pro 留给真正要用数据干活的日子", about: "Nichedawn 多少钱，每天能用多少次",
    pay: { lede: (days: number | null) => (days ? `前 ${days} 天免费试用全部功能，之后需要 Pro` : "大部分功能需要 Pro"), name: "免费试用", note: (days: number) => `注册后的前 ${days} 天，之后需要 Pro`, start: "开始免费试用", none: "没有 Pro", back: "可退款的上限",
      trial: (days: number) => `新账号注册后的前 ${days} 天，每天的次数和 Pro 一样。不用绑卡，不会扣款，到期自动结束。ADS试用期间购买 Pro 会马上生效，试用时用掉的次数不影响退款`,
      after: "没有 Pro 时", left: (open: string) => `${open ? `仍可使用对所有人开放的功能：${open}。` : ""}账号照常登录，你的列表和已买的点数都保留` },
    swap: { usd: "用信用卡付美元", yuan: "用支付宝或微信付人民币" }, per: { month: "每月", year: "每年" }, all: "全部次数和付款说明",
    names: { free: "免费", usd: { day: "Pro 1 天", month: "Pro 按月", year: "Pro 按年" }, yuan: { day: "Pro 1 天", month: `Pro ${PRO.days.month} 天`, year: "Pro 1 年" } },
    length: "买多久", lengths: { usd: { month: "月付", year: "年付" }, yuan: { month: `${PRO.days.month} 天`, year: "1 年" } },
    trying: "用来体验", first: (days: number) => `前 ${days} 天次数和 Pro 一样`, trial: ["免费试用", (days: number) => `新账号注册后的前 ${days} 天，每天的次数和 Pro 一样。不用绑卡，不会扣款，到期自动变回免费账号。ADS试用期间购买 Pro 会马上生效，试用时用掉的次数不影响退款`] as const, renews: "自动续费，随时可取消", once: "一次性付款，不自动续费", start: "注册免费账号", oneDay: "一次性付款，启用后用 24 小时", above: "次数同上", get: { usd: { day: "购买 1 天", month: "按月订阅", year: "按年订阅" }, yuan: { day: "购买 1 天", month: `购买 ${PRO.days.month} 天`, year: "购买 1 年" } },
    was: "按月买 12 次：", now: "按年的价格：", less: "比按月买 12 次便宜", each: (price: string, saved: string) => `相当于每月 ${price}，一年省 ${saved}`, times: (n: string) => `每天 ${n} 次`,
    what: "包含什么", feature: "每天次数", free: "免费账号", pro: "Pro", none: "不限", closed: "–",
    same: "两种都不限次数", termsShown: "列表和页面里看到的不同关键词", rows: "列表和页面里看到的插件，合计", month: `同上，${LIMITS.monthDays} 天合计`, holds: "“我的插件”能放几个", ads: "网站上的赞助", shown: "显示", hidden: "不显示", some: (plans: string[]) => `${plans.join("、")}不显示`, trialAds: { shown: "试用期间网站上仍会显示赞助。", hidden: "试用期间网站上不显示赞助。" },
    credits: { title: "点数充值", fact: CREDITS_ZH, back: `。点数在付款后 ${CREDITS.refundDays} 天内、这一笔一点都没用过时可以全额退款`, most: (checks: string | null, files: string | null) => (checks || files ? `。用点数也算在内，每天最多${[checks && `查词 ${checks} 次`, files && `下载 ${files} 次`].filter(Boolean).join("、")}` : ""), lede: "当天的次数用完后自动扣点，有没有 Pro 都能买", unit: (n: string) => `${n} 点`, each: (price: string, n: string) => `${n} 点 ${price}`, choose: "买多少点", buy: "购买点数", good: (days: number) => `一次性付款，${days} 天内有效`, per: (n: string) => `每 ${n} 点`, then: (days: number) => `当天次数用完后再扣，${days} 天内有效`, use: (n: number) => `每次 ${n} 点`, takes: "每次扣几点", rest: "其他有每天次数的功能", not: "不能用点数" },
    single: { fact: "买 1 天", back: "。1 天的启用后不能退" }, money: "退款",
    how: "购买前请看",
    card: [
      ["付款", "在 Stripe 的页面上用信用卡、Apple Pay、Google Pay 或 Link 付款，页面可能换算成你当地的货币。价格已含税"],
      ["卖家", "收据上的卖家是 Stripe 旗下的 Link，信用卡账单上显示 LINK.COM"],
      ["续费", "订阅在付款成功后马上生效，到期自动续费。随时可以在账号页取消，取消后用到已付的这一期结束"],
      ["买 1 天", `1 天的只付一次，由你在账号页自己启用，启用后 24 小时有效。付款后 ${PRO.startDays} 天内没有启用就作废`],
      [CREDITS_ZH, `一次性付款，当天的次数用完后自动使用。付款后 DAYS 天内有效，过期作废。没有得到结果的请求不扣点。在列表里，没有 Pro 的账号用点数还能看超过自己当天的条数，最多到 Pro 的量`],
      ["退款", `订阅不满意的话，${PRO.refundDays} 天内在账号页申请，只要每天都没超过NUMBERS，就全额退款，Pro 随即结束`],
      ["中国买家", "这种方式不向中国的买家开放，请用人民币付款"],
    ],
    facts: [
      ["付款", "以人民币标价，在 Stripe 的页面上用支付宝或微信支付付款。微信支付要扫码，请在电脑上打开"],
      ["生效", `${PRO.days.month} 天和 1 年在付款成功后马上生效，直接加在你的账号上，不寄送任何东西`],
      ["买 1 天", `1 天的只付一次，由你在账号页自己启用，启用后 24 小时有效。付款后 ${PRO.startDays} 天内没有启用就作废`],
      [CREDITS_ZH, `一次性付款，当天的次数用完后自动使用。付款后 DAYS 天内有效，过期作废。没有得到结果的请求不扣点。在列表里，没有 Pro 的账号用点数还能看超过自己当天的条数，最多到 Pro 的量`],
      ["续费", "到期不会自动续费。随时可以再买，天数接在后面"],
      ["退款", `不满意的话，付款后 ${PRO.refundDays} 天内在账号页申请，只要每天都没超过NUMBERS，就全额退款`],
    ],
    both: [["怎么算一次", `所有列表都按页算：每页 ${LIST.rows} 条，打开列表、翻一页、换排序、改筛选各算一次。一小时内回到看过的那一页不再算`], ["次数", "每天的次数在 UTC 0 点（北京时间早上 8 点）重新开始"]], alike: "。AI 应用里的查词也算一次即时查词",
    terms: "使用条款", privacy: "隐私政策", seller: "特定商取引法に基づく表記",
  },
};

/** The page without its middle, for the build to write under public/pricing/. */
export const pricingFiles = (tpl: string, landing: string): Record<string, string> => Object.fromEntries((["en", "zh"] as const).map((lang) => {
  const w = WORDS[lang];
  return [`${lang}.txt`, page(tpl, landing, {
    lang, path: pricingPath(lang), title: `${w.title} | Nichedawn`, description: w.about, alternates: { en: pricingPath("en"), zh: pricingPath("zh") },
    head: html`<meta property="og:type" content="website">`, main: raw(STAND_IN),
  })];
}));

/** The file under public/ behind an address, or null when it is not this page. */
export const pricingLang = (pathname: string): BlogLang | null => (pathname === pricingPath("en") ? "en" : pathname === pricingPath("zh") ? "zh" : null);
export const pricingFile = (lang: BlogLang) => `${PRICING}/${lang}.txt`;

/** How much a year saves over twelve months, in whole percent; 0 when it saves nothing. */
export const yearSaves = (s: { month: number; year: number }) => Math.max(0, Math.round(100 - (100 * s.year) / (12 * s.month)));

type Pay = "usd" | "yuan";
/** What holds for one of them: never more than what nobody gets past. Where it takes Pro once a trial is over (`pay`), whoever has none has what everybody has. */
const real = (rules: Rules, f: Feature, pay: boolean) => ({ member: setFor(rules, f, pay ? "visitor" : "member"), pro: setFor(rules, f, "pro") });
const NONE: TrialSaid = { days: null, pay: false };
/**
 * Who sees sponsors is said only while there are some to see and a plan that is offered hides them (/app/admin/sponsors).
 * free: whoever has neither a trial nor Pro. trial: null while there is none.
 */
const adsOf = (hides: SponsorPlan[] | null, plans: ProPlan[], trial: number | null) => (hides && [...plans, "free" as const, ...(trial ? ["trial" as const] : [])].some((p) => hides.includes(p)) ? hides : null);
const nameOf = (f: Feature, lang: BlogLang) => (lang === "zh" ? zh(FEATURE[f]) : null) ?? FEATURE[f];
/** Whether there is a number to say: not when both have it without a limit, nor when it is closed for both. */
const limits = (x: { member: Limit; pro: Limit }) => !(x.member === null && x.pro === null) && x.pro !== 0;
const count = (l: Limit, lang: BlogLang) => (l === null ? WORDS[lang].none : l === 0 ? WORDS[lang].closed : l.toLocaleString("en-US"));
/** While credits are sold too, Pro is not the only way on after the trial. */
const orCredits = (text: string, credits: boolean) => (credits ? text.replace(/needs? Pro/, "$& or credits").replace("需要 Pro", "$& 或点数") : text);

/** The way to pay that is shown: the one asked for, or the language's own, when it is sold. */
const wayOf = (offer: ProOffer, lang: BlogLang, pay: string | null): Pay => (offer.sub && (!offer.once || (pay ? pay === "usd" : lang === "en")) ? "usd" : "yuan");

/** Credits on the pricing page, bought with a slider (web/lib/topup.ts makes it say what is chosen). A plain form: without a script it still leads to the account page. */
function topUp(lang: BlogLang, offer: ProOffer, rules: Rules, way: Pay, pay: boolean) {
  const w = WORDS[lang].credits, { size, most, costs } = offer.pack, sign = way === "usd" ? "$" : "¥", price = (way === "usd" ? offer.sub! : offer.once!).credits, first = Math.min(most, 3 * size), n = (x: number) => x.toLocaleString("en-US");
  const of = FEATURES.filter((f) => limits(real(rules, f, pay)) && !(pay && setFor(rules, f, "member") === null)), paid = of.filter((f) => costs[f]), times = (c: number) => paid.filter((f) => costs[f] === c).length;
  // what most features take is said once, at the end
  const usual = paid.length ? paid.map((f) => costs[f]).reduce((a, b) => (times(b) > times(a) ? b : a)) : 0, not = of.filter((f) => !costs[f]);
  return html`<div class="prtop" id="credits"><div class="prtopby"><h2>${w.title}</h2><p>${w.lede}</p>
<form action="${APP}/account#credits" data-price="${price}" data-sign="${sign}"><input type="hidden" name="pay" value="${way}">
<p class="prcost"><output><b>${sign}${(first / size) * price}</b><span>${w.unit(n(first))}</span></output></p>
<input type="range" name="credits" min="${size}" max="${most}" step="${size}" value="${first}" aria-label="${w.choose}" data-unit="${w.unit("#")}">
<p class="prnote"><span>${w.each(sign + price, n(size))}</span><span>${w.good(offer.pack.days)}</span></p><button class="btn big">${w.buy}</button></form></div>
<div class="prcol"><p class="prtakes">${w.takes}</p><ul>${paid.filter((f) => costs[f] !== usual).map((f) => html`<li><span>${nameOf(f, lang)}</span><b>${w.unit(n(costs[f]))}</b></li>`)}${usual ? html`<li><span>${w.rest}</span><b>${lang === "en" && usual === 1 ? "1 credit" : w.unit(n(usual))}</b></li>` : null}${not.map((f) => html`<li><span>${nameOf(f, lang)}</span><b>${w.not}</b></li>`)}</ul></div></div>`;
}

/** The columns, and under them the smaller ways on: the other way to pay, and from the landing page the page with everything. */
function columns(lang: BlogLang, offer: ProOffer, rules: Rules, way: Pay, onPage: boolean, { days: trial, pay }: TrialSaid, hides: SponsorPlan[] | null) {
  const w = WORDS[lang], sale = way === "usd" ? offer.sub! : offer.once!, sign = way === "usd" ? "$" : "¥", other = way === "usd" ? "yuan" : "usd", plans = plansOf(sale);
  // a year is held against twelve single months only while those are sold
  const less = plans.includes("month") ? yearSaves(sale) : 0, twelve = 12 * sale.month;
  const ads = adsOf(hides, plans, trial), adsFor = (p: SponsorPlan) => (ads!.includes(p) ? w.hidden : w.shown);
  /** Whether sponsors are seen, for a tile of one plan or for the length that is picked. */
  const adsIn = (of: SponsorPlan[]) => (new Set(of.map(adsFor)).size > 1 ? html`<b class="prturn">${of.map((p) => html`<span class="pr-${p}">${adsFor(p)}</span>`)}</b>` : html`<b>${adsFor(of[0]!)}</b>`);
  const named = NAMED.filter((f) => limits(real(rules, f, pay)));
  const gives = (who: "member" | "pro", of: SponsorPlan[]) => html`<ul>${named.map((f) => {
    const l = real(rules, f, pay)[who];
    return html`<li><span>${nameOf(f, lang)}</span><b>${l ? w.times(count(l, lang)) : count(l, lang)}</b></li>`;
  })}${isOff(rules, "mine") ? null : html`<li><span>${w.holds}</span><b>${holdsOf(rules)[who]}</b></li>`}${ads ? html`<li><span>${w.ads}</span>${adsIn(of)}</li>` : null}</ul>`;
  const H = raw(onPage ? "h2" : "h3");
  const savesOn = (p: ProPlan) => p === "year" && less > 0, Less = () => html`<strong class="prless">−${less}%<span class="prhide"> ${w.less}</span></strong>`;
  // a month and a year share a tile when both are sold: two radio buttons turn it, and it works without a script
  const both = plans.includes("month") && plans.includes("year"), tiles: ProPlan[][] = both ? [...(plans.includes("day") ? [["day" as const]] : []), ["month", "year"]] : plans.map((p) => [p]);
  /** What each length of a tile says in one place. They lie on each other, so that nothing moves when it is turned. */
  const each = (of: ProPlan[], say: (p: ProPlan) => Raw) => (of.length > 1 ? html`<div class="prturn">${of.map((p) => html`<div class="pr-${p}">${say(p)}</div>`)}</div>` : say(of[0]!));
  const cost = (p: ProPlan) => html`<p class="prcost">${savesOn(p) ? html`<s><span class="prhide">${w.was} </span>${sign}${twelve}</s><span class="prhide">${w.now} </span>` : null}<b>${sign}${sale[p]}</b>${way === "usd" && p !== "day" ? html`<span>${w.per[p]}</span>` : null}</p>`;
  const note = (p: ProPlan) => html`<p class="prnote">${p === "day" ? w.oneDay : savesOn(p) ? w.each(sign + (sale.year / 12).toFixed(sale.year % 12 ? 2 : 0), sign + (twelve - sale.year)) : way === "usd" ? w.renews : w.once}</p>`;
  const tile = (of: ProPlan[], i: number) => {
    const main = i === tiles.length - 1, p = of[0]!, name = `pr-${lang}`;
    const head = of.length > 1 ? html`<div class="prhead"><${H}>Pro</${H}><fieldset class="prpick"><legend class="prhide">${w.length}</legend>${of.map((x) => html`<label><input type="radio" name="${name}" value="${x}"${x === "year" ? raw(" checked") : null}><span>${w.lengths[way][x as "month" | "year"]}</span>${savesOn(x) ? Less() : null}</label>`)}</fieldset></div>`
      : html`<${H}>${w.names[way][p]}${savesOn(p) ? Less() : null}</${H}>`;
    // on a phone the uses are not said again; what differs is
    const differs = !!ads && of.some((x) => adsFor(x) !== adsFor(plans[0]!));
    return html`
<div class="prcol${main ? " prmain" : ""}">${head}${each(of, cost)}${each(of, note)}${each(of, (x) => html`<a class="btn${main ? " cta" : ""} big" href="${APP}/account?pay=${way}&amp;plan=${x}#pro">${w.get[way][x]}</a>`)}${gives("pro", of)}${i ? html`<p class="prabove">${w.above}${differs ? html`<span class="prdiff"><span>${w.ads}</span>${adsIn(of)}</span>` : null}</p>` : null}</div>`;
  };
  const first = !pay || !!trial, credits = sellsCredits(sale), tileOfCredits = credits && !onPage;
  // on the landing page credits are a tile like the others, between the free one and Pro (Grant's order): the price of one pack, and what each use named beside takes. How many is chosen on the account page
  const Credits = () => {
    const c = w.credits, { size, days, costs } = offer.pack;
    return html`
<div class="prcol"><${H}>${c.title}</${H}><p class="prcost"><b>${sign}${sale.credits}</b><span>${c.per(size.toLocaleString("en-US"))}</span></p><p class="prnote">${c.then(days)}</p><a class="btn big" href="${APP}/account?pay=${way}#credits">${c.buy}</a><ul>${named.map((f) => html`<li><span>${nameOf(f, lang)}</span><b>${costs[f] ? c.use(costs[f]) : c.not}</b></li>`)}</ul></div>`;
  };
  return html`<div class="prcols" style="--n:${tiles.length + (first ? 1 : 0) + (tileOfCredits ? 1 : 0)}">
${!first ? null : pay ? html`<div class="prcol"><${H}>${w.pay.name}</${H}><p class="prcost"><b>${sign}0</b></p><p class="prnote">${orCredits(w.pay.note(trial!), credits)}</p><a class="btn big" href="${APP}/login">${w.pay.start}</a>${gives("pro", ["trial"])}</div>` : html`<div class="prcol"><${H}>${w.names.free}</${H}><p class="prcost"><b>${sign}0</b></p><p class="prnote">${trial ? w.first(trial) : w.trying}</p><a class="btn big" href="${APP}/login">${w.start}</a>${gives("member", ["free"])}</div>`}${tileOfCredits ? Credits() : null}${tiles.map(tile)}
</div>
${credits && onPage ? topUp(lang, offer, rules, way, pay) : null}
${offer.once && offer.sub || !onPage ? html`<p class="prways">${offer.once && offer.sub ? html`<a href="${onPage ? "" : pricingPath(lang)}?pay=${other}">${w.swap[other]}</a>` : null}${onPage ? null : html`<a href="${pricingPath(lang)}">${w.all}</a>`}</p>` : null}`;
}

/**
 * The landing page with the prices in their place, or without them while nothing is sold. The English address is also read in Chinese
 * by whoever chose that (web/shell/i18n.ts), and Chinese begins with yuan, so it holds both and landing.css shows the one of the language.
 */
export function landingPrices(text: string, lang: BlogLang, offer: ProOffer | null, rules: Rules | null, trial: TrialSaid = NONE, hides: SponsorPlan[] | null = null): string {
  const part = (l: BlogLang) => {
    const w = WORDS[l], way = wayOf(offer!, l, null), credits = sellsCredits(way === "usd" ? offer!.sub! : offer!.once!);
    return html`<div lang="${TAG[l]}" translate="no"><h2>${w.title}</h2><p class="lpseclede">${trial.pay ? orCredits(w.pay.lede(trial.days), credits) : w.lede}</p>
${columns(l, offer!, rules!, way, false, trial, hides)}</div>`;
  };
  const main = offer && rules ? html`<section class="lpsec lpprices" id="pricing">
${(lang === "zh" ? (["zh"] as const) : (["en", "zh"] as const)).map(part)}
</section>`.value : "";
  return text.replace(STAND_IN, () => main);
}

export function pricingPage(frame: string, lang: BlogLang, offer: ProOffer, rules: Rules, asked: string | null = null, trial: TrialSaid = NONE, hides: SponsorPlan[] | null = null): string {
  const w = WORDS[lang], way = wayOf(offer, lang, asked), { days, pay } = trial, legal = `/legal/${lang === "zh" ? "zh/" : ""}`;
  const of = FEATURES.map((f) => ({ f, ...real(rules, f, pay) })), same = of.filter((x) => x.member === null && x.pro === null), limited = of.filter(limits), holds = holdsOf(rules), caps = capsOf(rules);
  const sale = way === "usd" ? offer.sub! : offer.once!, plans = plansOf(sale), day = plans.includes("day"), credits = sellsCredits(sale);
  const ads = adsOf(hides, plans, days), without = plans.filter((p) => ads?.includes(p));
  const each = (l: Limit) => (l ? w.times(count(l, lang)) : count(l, lang));
  const open = pay ? of.filter((x) => x.member !== 0 && x.pro !== 0).map((x) => (x.member === null ? nameOf(x.f, lang) : `${nameOf(x.f, lang)}${lang === "zh" ? `（${each(x.member)}）` : ` (${each(x.member)})`}`)).join(lang === "zh" ? "、" : ", ") : "";
  // where it takes Pro the table also says up to where the money goes back: rules.ts, pastFree
  const row = (name: string, free: string, back: string, pro: string) => html`<tr><td>${name}</td><td>${free}</td>${pay ? html`<td>${back}</td>` : null}<td>${pro}</td></tr>`;
  // what is not sold is not spoken of
  const facts = [...(days ? [[w.trial[0], (pay ? w.pay.trial(days) : w.trial[1](days)).replace("ADS", () => (ads ? w.trialAds[ads.includes("trial") ? "hidden" : "shown"] : ""))]] : []), ...(pay ? [[w.pay.after, w.pay.left(open)]] : []), ...(way === "usd" ? w.card : w.facts), ...w.both].filter(([k]) => (k !== w.single.fact || day) && (k !== w.credits.fact || credits)).map(([k, v]) => [k, v!.replace("NUMBERS", w.numbers[pay ? "pay" : "free"])]).map(([k, v]) => [k, (k === w.credits.fact ? v!.replace("DAYS", String(offer.pack.days)) : v)
    + (k === w.credits.fact ? w.credits.most(limited.some((x) => x.f === "check") ? count(caps.check, lang) : null, limited.some((x) => x.f === "download") ? count(caps.download, lang) : null) : k === w.money ? (day ? w.single.back : "") + (credits ? w.credits.back : "") : k === w.both[1]![0] && !isOff(rules, "check") && !isOff(rules, "mcp") ? w.alike : "")]);
  const main = html`<header class="bghead"><h1>${w.title}</h1><p>${pay ? orCredits(w.pay.lede(days), credits) : w.lede}</p></header>
${columns(lang, offer, rules, way, true, trial, hides)}
<div class="prmore"><section class="md"><h2>${w.what}</h2>
<table class="prtable${pay ? " prwide" : ""}"><thead><tr><th>${w.feature}</th><th>${pay ? w.pay.none : w.free}</th>${pay ? html`<th>${w.pay.back}</th>` : null}<th>${w.pro}</th></tr></thead>
<tbody>${limited.map((x) => row(nameOf(x.f, lang), count(x.member, lang), count(setFor(rules, x.f, "member"), lang), count(x.pro, lang)))}${row(w.termsShown, count(pay ? 0 : caps.terms.member, lang), w.closed, count(caps.terms.pro, lang))}${row(w.rows, count(pay ? 0 : caps.rows.member, lang), w.closed, count(caps.rows.pro, lang))}${row(w.month, count(pay ? 0 : caps.month.member, lang), w.closed, count(caps.month.pro, lang))}${isOff(rules, "mine") ? null : row(w.holds, pay && real(rules, "mine", pay).member === 0 ? w.closed : String(holds.member), w.closed, String(holds.pro))}${ads ? row(w.ads, ads.includes("free") ? w.hidden : w.shown, w.closed, without.length === plans.length ? w.hidden : without.length ? w.some(without.map((p) => w.names[way][p])) : w.shown) : null}</tbody></table>
${same.length ? html`<p class="prsame"><span>${w.same}</span>${same.map((x) => html`<span>${nameOf(x.f, lang)}</span>`)}</p>` : null}
<h2>${w.how}</h2>
<dl class="prfacts">${facts.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl></section>
<p class="bgfacts"><a href="${legal}terms">${w.terms}</a><a href="${legal}privacy">${w.privacy}</a><a href="${legal}commerce">${w.seller}</a><a href="mailto:${CONTACT}">${CONTACT}</a></p></div>`.value;
  return frame.replace(STAND_IN, () => main);
}
