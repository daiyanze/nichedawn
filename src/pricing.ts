/**
 * What Pro costs and gives, as a plain page (/pricing, and /pricing/zh in Chinese) that reads without a script or a login:
 * Alipay and WeChat Pay ask for that of a site that takes their payments. The build writes the frame (pricingFiles), and the
 * Worker puts the prices and limits of the moment into it (pricingPage), since both are changed on the admin pages. While Pro is not sold the page is not there.
 * It shows one way to pay at a time: by card in US dollars (prosub.ts) or in yuan (pro.ts). English begins with the first and Chinese with the second, and a link leads to the other.
 * Pro is one thing sold for three lengths of time, so it is one card with a switch between the lengths: radio buttons and CSS, no script.
 */
import { html, raw } from "../lean/html";
import { FEATURE } from "../web/lib/features";
import { zh } from "../web/shell/zh";
import { page, type BlogLang } from "./blog";
import { APP, CONTACT, MINE, PRO } from "./config";
import { FEATURES } from "./features";
import type { Limit, ProOffer, ProPlan, Rules } from "./me";

export const PRICING = "/pricing";
export const pricingPath = (lang: BlogLang) => (lang === "en" ? PRICING : `${PRICING}/${lang}`);
const STAND_IN = "<!--pricing-->";

const WORDS = {
  en: {
    title: "Pricing", lede: "A free account is for trying things out. Pro is for days when you work with the data",
    swap: { usd: "Pay in US dollars by card", yuan: "Pay in yuan with Alipay or WeChat Pay" }, long: "How long", monthly: "Monthly", yearly: "Yearly", per: { month: "a month", year: "a year" }, renews: "Renews until you cancel", subscribe: "Subscribe",
    plan: { day: "1 day", month: `${PRO.days.month} days`, year: "1 year" }, once: "Paid once", start: `Start it within ${PRO.startDays} days`, each: (price: string) => `${price} a month`, buy: "Buy",
    what: "What you get", feature: "Uses a day", free: "Free account", pro: "Pro", none: "No limit", closed: "–",
    same: "Without a limit in both", holds: "Extensions on My extensions", ads: "Sponsors on the site", shown: "Shown", hidden: "Hidden",
    how: "Good to know",
    card: [
      ["Payment", "You pay by card, Apple Pay, Google Pay or Link on a page of Stripe, which can show the price in your own currency. Taxes are included"],
      ["Seller", "The seller on your receipt is Link, a company of Stripe. Your card statement says LINK.COM"],
      ["Renewal", "A subscription starts as soon as the payment is through, and renews itself. Cancel on the account page whenever you like: it then runs to the end of what you paid"],
      ["A single day", `A single day is paid once. You start it yourself on the account page, within ${PRO.startDays} days of paying, and it lasts 24 hours. After those ${PRO.startDays} days it is gone`],
      ["Money back", `If you are not happy with a subscription, ask for your money back on the account page within ${PRO.refundDays} days of subscribing. You get all of it as long as no day went past the numbers of a free account, and Pro ends at once. A single day can be sent back until you start it`],
      ["In China", "This way is not open to buyers in China. They can pay in yuan with Alipay or WeChat Pay"],
    ],
    facts: [
      ["Payment", "You pay in yuan with Alipay or WeChat Pay, on a page of Stripe. WeChat Pay shows a code to scan, so open it on a computer"],
      ["Start", `${PRO.days.month} days and a year start as soon as the payment is through. Nothing is sent to you: the higher limits are on your account`],
      ["A single day", `You start a single day yourself on the account page, within ${PRO.startDays} days of paying, and it lasts 24 hours. After those ${PRO.startDays} days it is gone`],
      ["Renewal", "It does not renew itself. Buy again whenever you like, and the days are added to the end"],
      ["Money back", `If you are not happy with it, ask for your money back on the account page within ${PRO.refundDays} days. You get all of it as long as no day went past the numbers of a free account. A single day can be sent back until you start it`],
    ],
    both: [["Counting", "The counts start again every day at 00:00 UTC. A check made by an AI app counts as an instant check too"]],
    terms: "Terms of use", privacy: "Privacy policy", seller: "特定商取引法に基づく表記",
  },
  zh: {
    title: "价格", lede: "免费账号用来体验，Pro 留给真正要用数据干活的日子",
    swap: { usd: "用信用卡付美元", yuan: "用支付宝或微信付人民币" }, long: "买多久", monthly: "按月", yearly: "按年", per: { month: "每月", year: "每年" }, renews: "自动续费，随时可取消", subscribe: "订阅",
    plan: { day: "1 天", month: `${PRO.days.month} 天`, year: "1 年" }, once: "一次性付款", start: `${PRO.startDays} 天内启用`, each: (price: string) => `相当于每月 ${price}`, buy: "购买",
    what: "包含什么", feature: "每天次数", free: "免费账号", pro: "Pro", none: "不限", closed: "–",
    same: "两种都不限次数", holds: "“我的插件”能放几个", ads: "网站上的赞助", shown: "显示", hidden: "不显示",
    how: "购买前请看",
    card: [
      ["付款", "在 Stripe 的页面上用信用卡、Apple Pay、Google Pay 或 Link 付款，页面可能换算成你当地的货币。价格已含税"],
      ["卖家", "收据上的卖家是 Stripe 旗下的 Link，信用卡账单上显示 LINK.COM"],
      ["续费", "订阅在付款成功后马上生效，到期自动续费。随时可以在账号页取消，取消后用到已付的这一期结束"],
      ["买 1 天", `1 天的只付一次，由你在账号页自己启用，启用后 24 小时有效。付款后 ${PRO.startDays} 天内没有启用就作废`],
      ["退款", `订阅不满意的话，${PRO.refundDays} 天内在账号页申请，只要每天都没超过免费账号的次数，就全额退款，Pro 随即结束。1 天的启用后不能退`],
      ["中国买家", "这种方式不向中国的买家开放，请用人民币付款"],
    ],
    facts: [
      ["付款", "以人民币标价，在 Stripe 的页面上用支付宝或微信支付付款。微信支付要扫码，请在电脑上打开"],
      ["生效", `${PRO.days.month} 天和 1 年在付款成功后马上生效，直接加在你的账号上，不寄送任何东西`],
      ["买 1 天", `1 天的由你在账号页自己启用，启用后 24 小时有效。付款后 ${PRO.startDays} 天内没有启用就作废`],
      ["续费", "到期不会自动续费。随时可以再买，天数接在后面"],
      ["退款", `不满意的话，付款后 ${PRO.refundDays} 天内在账号页申请，只要每天都没超过免费账号的次数，就全额退款。1 天的启用后不能退`],
    ],
    both: [["次数", "每天的次数在 UTC 0 点（北京时间早上 8 点）重新开始。AI 应用里的查词也算一次即时查词"]],
    terms: "使用条款", privacy: "隐私政策", seller: "特定商取引法に基づく表記",
  },
};

/** The page without its middle, for the build to write under public/pricing/. */
export const pricingFiles = (tpl: string, landing: string): Record<string, string> => Object.fromEntries((["en", "zh"] as const).map((lang) => {
  const w = WORDS[lang];
  return [`${lang}.txt`, page(tpl, landing, {
    lang, path: pricingPath(lang), title: `${w.title} | Nichedawn`, description: w.lede, alternates: { en: pricingPath("en"), zh: pricingPath("zh") },
    head: html`<meta property="og:type" content="website">`, main: raw(STAND_IN),
  })];
}));

/** The file under public/ behind an address, or null when it is not this page. */
export const pricingLang = (pathname: string): BlogLang | null => (pathname === pricingPath("en") ? "en" : pathname === pricingPath("zh") ? "zh" : null);
export const pricingFile = (lang: BlogLang) => `${PRICING}/${lang}.txt`;

/** How much a year saves over twelve months, in whole percent; 0 when it saves nothing. */
export const yearSaves = (s: { month: number; year: number }) => Math.max(0, Math.round(100 - (100 * s.year) / (12 * s.month)));

export function pricingPage(frame: string, lang: BlogLang, offer: ProOffer, rules: Rules, pay: string | null = null): string {
  const w = WORDS[lang], name = (f: (typeof FEATURES)[number]) => (lang === "zh" ? zh(FEATURE[f]) : null) ?? FEATURE[f];
  const cell = (l: Limit) => (l === null ? w.none : l === 0 ? w.closed : l.toLocaleString("en-US"));
  const of = FEATURES.map((f) => ({ f, ...rules.features[f] })), differ = of.filter((x) => x.member !== x.pro), same = of.filter((x) => x.member === null && x.pro === null);
  const { once, sub } = offer, card = !!sub && (!once || (pay ? pay === "usd" : lang === "en")), way = card ? "usd" : "yuan";
  const less = (s: { month: number; year: number }) => (yearSaves(s) ? `−${yearSaves(s)}%` : null);
  const each = (sign: string, year: number) => w.each(sign + (year / 12).toFixed(year % 12 ? 2 : 0));
  /** One length of time: its name on the switch, what is paid, and what goes with it. */
  type Plan = { id: ProPlan; name: string; less?: string | null; price: string; unit?: string; lines: string[]; buy: string };
  const plans: Plan[] = card
    ? [
      { id: "day", name: w.plan.day, price: `$${sub!.day}`, lines: [w.once, w.start], buy: w.buy },
      { id: "month", name: w.monthly, price: `$${sub!.month}`, unit: w.per.month, lines: [w.renews], buy: w.subscribe },
      { id: "year", name: w.yearly, less: less(sub!), price: `$${sub!.year}`, unit: w.per.year, lines: [each("$", sub!.year), w.renews], buy: w.subscribe },
    ]
    : [
      { id: "day", name: w.plan.day, price: `¥${once!.day}`, lines: [w.once, w.start], buy: w.buy },
      { id: "month", name: w.plan.month, price: `¥${once!.month}`, lines: [w.once], buy: w.buy },
      { id: "year", name: w.plan.year, less: less(once!), price: `¥${once!.year}`, lines: [each("¥", once!.year), w.once], buy: w.buy },
    ];
  const other = card ? "yuan" : "usd", legal = `/legal/${lang === "zh" ? "zh/" : ""}`;
  const main = html`<header class="bghead prhead"><h1>${w.title}</h1><p>${w.lede}</p></header>
<fieldset class="prcard"><legend class="prhide">${w.long}</legend>
${plans.map((_, i) => html`<input class="prhide" type="radio" name="long" id="long${i}"${i === 2 ? raw(" checked") : null}>`)}
<h2>Pro</h2>
<div class="prlong">${plans.map((p, i) => html`<label for="long${i}">${p.name}${p.less ? html` <small>${p.less}</small>` : null}</label>`)}</div>
<div class="prplans">${plans.map((p) => html`<div><p class="prprice"><b>${p.price}</b>${p.unit ? html` <span>${p.unit}</span>` : null}</p><p class="prwith">${p.lines.map((l) => html`<span>${l}</span>`)}</p><a class="btn cta big" href="${APP}/account?pay=${way}&amp;plan=${p.id}#pro" aria-label="${`${p.buy}: ${p.name}`}">${p.buy}</a></div>`)}</div>
</fieldset>
${once && sub ? html`<p class="prswap"><a href="?pay=${other}">${w.swap[other]}</a></p>` : null}
<section class="md prmore"><h2>${w.what}</h2>
<table class="prtable"><thead><tr><th>${w.feature}</th><th>${w.free}</th><th>${w.pro}</th></tr></thead>
<tbody>${differ.map((x) => html`<tr><td>${name(x.f)}</td><td>${cell(x.member)}</td><td>${cell(x.pro)}</td></tr>`)}<tr><td>${w.holds}</td><td>${MINE.free}</td><td>${MINE.pro}</td></tr><tr><td>${w.ads}</td><td>${w.shown}</td><td>${w.hidden}</td></tr></tbody></table>
${same.length ? html`<p class="prsame"><span>${w.same}</span>${same.map((x) => html`<span>${name(x.f)}</span>`)}</p>` : null}
<h2>${w.how}</h2>
<dl class="prfacts">${[...(card ? w.card : w.facts), ...w.both].map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl></section>
<p class="bgfacts"><a href="${legal}terms">${w.terms}</a><a href="${legal}privacy">${w.privacy}</a><a href="${legal}commerce">${w.seller}</a><a href="mailto:${CONTACT}">${CONTACT}</a></p>`.value;
  return frame.replace(STAND_IN, () => main);
}
