/** The mails to a sponsor, one for each thing that happens to a sponsorship (sponsors.ts). Each says what happened, what comes next, and leads to its page. */
import { APP, SPONSOR } from "./config";
import { HOME } from "./home";
import { frame, heading, link, para, small, type Mail, type MailLang } from "./mail";
import type { SponsorPlace } from "./me";
import { dayWords, onGithub } from "./places";

export type SponsorNews = "asked" | "change-asked" | "approved" | "paid" | "live" | "ending" | "declined" | "lapsed" | "words-ok" | "words-no" | "longer" | "stopped" | "refunded";
export interface SponsorFacts { name: string; line: string; zh: string; places: SponsorPlace[]; start: string; ends: string; price: number; said: string | null; pay: string | null; due: number | null; by: string; today: string }

export const PLACE_NAMES: Record<MailLang, Record<SponsorPlace, string>> = {
  en: { table: "first row of the table", rail: "foot of the sidebar", blog: "end of blog posts" },
  zh: { table: "数据表第一行", rail: "左栏下部", blog: "博客文末" },
};
const list = (l: MailLang, p: SponsorPlace[]) => [...p.map((x) => PLACE_NAMES[l][x]), ...(onGithub(p) ? [l === "zh" ? "GitHub 主页" : "GitHub page"] : [])].join(l === "zh" ? "、" : ", ");

/** Title, then paragraphs. `go` is the label of the link: to the payment when there is one to make, else to the page of the sponsorship. */
interface Words { title: string; text: (string | null)[]; go: string }

export function sponsorMail(lang: MailLang, what: SponsorNews, f: SponsorFacts): Mail {
  const d = (day: string) => dayWords(day, lang, f.today), when = lang === "zh" ? `${d(f.start)}到 ${d(f.ends)}` : `${d(f.start)} to ${d(f.ends)}`, where = list(lang, f.places);
  const due = f.due ? d(new Date(f.due).toISOString().slice(0, 10)) : "", days = SPONSOR.refundDays;
  const en: Record<SponsorNews, Words> = {
    asked: { title: `We have your application for ${f.name}`, text: [`${where}, ${when}, $${f.price}.`, `We answer by ${f.by}. The place is kept for you until then, and there is nothing to pay yet.`], go: "See how it stands" },
    "change-asked": { title: `${f.name}: please change something`, text: [f.said, `The place stays yours for ${SPONSOR.askDays} days.`], go: "Change it" },
    approved: { title: `${f.name} is approved`, text: [f.said, `It will read: ${f.name}. ${f.line}`, f.zh ? `For people who read Chinese: ${f.zh}` : null, `${where}, ${when}, $${f.price}. Please pay by ${due}: the place is kept for you until then. After that it goes up by itself.`], go: `Pay $${f.price}` },
    paid: { title: `Thank you, ${f.name} is booked`, text: [`We have your $${f.price}. ${where}, ${when}.`, `It goes up and comes down by itself. If you are not happy with it within ${days} days of the start, you get the whole price back.`], go: "See it" },
    live: { title: `${f.name} is up`, text: [`It is shown until ${d(f.ends)}: ${where}.`, `Views and clicks are counted by the day. If you are not happy with it, ask for your money back until ${d(new Date(Date.parse(f.start) + (days - 1) * 86400_000).toISOString().slice(0, 10))}.`], go: "See the counts" },
    ending: { title: `${f.name} is shown until ${d(f.ends)}`, text: ["Would you like to go on? If you ask now and the place is free, there is no gap."], go: "Go on for 30 days" },
    declined: { title: `We cannot take ${f.name}`, text: [f.said, "Nothing was charged."], go: "See the application" },
    lapsed: { title: `The place for ${f.name} is free again`, text: ["We did not hear from you in time, so we stopped keeping it. Nothing was charged, and your text is still there if you want to ask again."], go: "Ask again" },
    "words-ok": { title: `The new text for ${f.name} is up`, text: [f.said, `It reads: ${f.name}. ${f.line}`, f.zh ? `For people who read Chinese: ${f.zh}` : null], go: "See it" },
    "words-no": { title: `The new text for ${f.name} was not taken`, text: [f.said, "The one before stays up."], go: "Write another" },
    longer: { title: `${f.name} is shown longer`, text: [f.said, `The new last day is ${d(f.ends)}. There is nothing to pay.`], go: "See it" },
    stopped: { title: `${f.name} was taken down`, text: [f.said], go: "See the details" },
    refunded: { title: `Your $${f.price} is on its way back`, text: [`We have sent back the whole price for ${f.name}. It can take your bank a few days to show it.`], go: "See the details" },
  };
  const zh: Record<SponsorNews, Words> = {
    asked: { title: `收到了 ${f.name} 的赞助申请`, text: [`${where}，${when}，$${f.price}。`, `我们会在 ${f.by}前答复。位置从现在起为你留着，现在不用付款。`], go: "看进度" },
    "change-asked": { title: `${f.name}：有个地方请你改一下`, text: [f.said, `位置再为你留 ${SPONSOR.askDays} 天。`], go: "去修改" },
    approved: { title: `${f.name} 通过了`, text: [f.said, `中文页面会显示：${f.name}，${f.zh || f.line}`, f.zh ? `英文页面会显示：${f.name}. ${f.line}` : null, `${where}，${when}，$${f.price}。请在 ${due}前付款，位置为你留到那天。付款后到日子自动上线。`], go: `付款 $${f.price}` },
    paid: { title: `谢谢，${f.name} 已经订好`, text: [`收到你的 $${f.price}。${where}，${when}。`, `到日子自动上线，到期自动撤下。上线 ${days} 天内不满意，全额退款。`], go: "去看看" },
    live: { title: `${f.name} 上线了`, text: [`显示到 ${d(f.ends)}：${where}。`, `每天的展示和点击次数都能看到。不满意的话，${d(new Date(Date.parse(f.start) + (days - 1) * 86400_000).toISOString().slice(0, 10))}前可以申请全额退款。`], go: "看次数" },
    ending: { title: `${f.name} 显示到 ${d(f.ends)}`, text: ["要继续吗？位置空着的话，现在申请就能接上，中间不断。"], go: "再续 30 天" },
    declined: { title: `${f.name} 这次没法接`, text: [f.said, "没有产生任何费用。"], go: "看申请" },
    lapsed: { title: `${f.name} 的位置已经放开`, text: ["没有等到你的回应，所以位置不再保留。没有产生费用，你填的内容还在，想要时可以再申请。"], go: "再申请一次" },
    "words-ok": { title: `${f.name} 的新文案已上线`, text: [f.said, `中文页面显示：${f.name}，${f.zh || f.line}`, f.zh ? `英文页面显示：${f.name}. ${f.line}` : null], go: "去看看" },
    "words-no": { title: `${f.name} 的新文案没有通过`, text: [f.said, "现在显示的还是原来那份。"], go: "重新写一份" },
    longer: { title: `${f.name} 多显示几天`, text: [f.said, `新的最后一天是 ${d(f.ends)}，不用付款。`], go: "去看看" },
    stopped: { title: `${f.name} 已撤下`, text: [f.said], go: "看详情" },
    refunded: { title: `$${f.price} 已退回`, text: [`${f.name} 的费用已全额退回，到账可能要等银行几天。`], go: "看详情" },
  };
  const t = (lang === "zh" ? zh : en)[what], text = t.text.filter((x): x is string => !!x), mine = `${HOME}${APP}/sponsor/mine`;
  const href = what === "approved" && f.pay ? f.pay : mine, foot = lang === "zh" ? `有问题写信到 ${SPONSOR.contact}` : `Questions? Write to ${SPONSOR.contact}`;
  return {
    subject: t.title,
    html: frame({ lang, title: t.title, preview: text[0] ?? t.title, body: heading(t.title) + text.map(para).join("") + link(t.go, href) + (href === mine ? "" : link(lang === "zh" ? "看进度" : "See how it stands", mine)) + small(foot) }),
    text: `${t.title}\n\n${text.join("\n\n")}\n\n${t.go}: ${href}\n\n${foot}\n`,
  };
}
