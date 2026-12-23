/** The status page and its Atom feed, from what store.ts read. Everything is in the page itself: nothing is loaded from the site it tells about. */
import { html, raw } from "../../lean/html";
import siteCss from "../../web/app.css" with { type: "text" };
import { PARTS, STATUS, utcDay, type Part, type State } from "./checks";
import css from "./status.css" with { type: "text" };
import type { Day, Incident, Known } from "./store";

export type Lang = "en" | "zh";
const LIST = { en: new Intl.ListFormat("en"), zh: new Intl.ListFormat("zh") };
const s = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

const WORDS = {
  en: {
    tag: "en", title: "Nichedawn status", other: "中文", otherTag: "zh-CN",
    parts: { site: "Website", data: "Search and lookups", accounts: "Logging in", mcp: "Agent access (MCP)", scan: "Daily scan" } as Record<Part, string>,
    all: { up: "Everything is working", some: "Some parts are not working", down: "Nichedawn is down", late: "Today’s data is late", unknown: "The checks have stopped", none: "No checks yet" },
    state: { up: "Working", down: "Down", late: "Late" } as Record<State, string>,
    checked: (t: string) => `Last checked ${t}, once a minute`,
    ago: (n: number) => `${n} days ago`, today: "Today", up: (p: string, n: number) => `${p}% up in ${s(n, "day")}`, onTime: (p: string, n: number) => `${p}% on time in ${s(n, "day")}`, noChecks: "No checks",
    past: "Incidents", none: (since: string) => (since ? `None since the checks began on ${since}` : "None"),
    what: (names: string[], state: State) => (state === "late" ? "The day’s data came late" : `${LIST.en.format(names)} did not work`),
    going: (t: string) => `Since ${t}`, long: (m: number) => (m < 60 ? s(m, "minute") : m < 1440 ? `${s(Math.floor(m / 60), "hour")}${m % 60 ? ` ${s(m % 60, "minute")}` : ""}` : `${s(Math.floor(m / 1440), "day")}${Math.floor((m % 1440) / 60) ? ` ${s(Math.floor((m % 1440) / 60), "hour")}` : ""}`),
    downFor: (t: string) => `down for ${t}`, lateFor: (t: string) => `late by ${t}`, open: "Open Nichedawn", feed: "Atom feed", join: ", ",
  },
  zh: {
    tag: "zh-CN", title: "Nichedawn 服务状态", other: "English", otherTag: "en",
    parts: { site: "网站", data: "搜索和查询", accounts: "登录", mcp: "AI 助手接入（MCP）", scan: "每日扫描" } as Record<Part, string>,
    all: { up: "一切正常", some: "部分功能不可用", down: "Nichedawn 目前打不开", late: "今天的数据晚了", unknown: "检查已中断", none: "还没有检查记录" },
    state: { up: "正常", down: "不可用", late: "晚了" } as Record<State, string>,
    checked: (t: string) => `最近一次检查 ${t}，每分钟一次`,
    ago: (n: number) => `${n} 天前`, today: "今天", up: (p: string, n: number) => `${n} 天可用 ${p}%`, onTime: (p: string, n: number) => `${n} 天准时 ${p}%`, noChecks: "没有检查",
    past: "故障记录", none: (since: string) => (since ? `从 ${since} 开始检查以来没有故障` : "没有"),
    what: (names: string[], state: State) => (state === "late" ? "当天的数据来晚了" : `${names.join("、")}不可用`),
    going: (t: string) => `从 ${t} 开始，还没恢复`, long: (m: number) => (m < 60 ? `${m} 分钟` : m < 1440 ? `${Math.floor(m / 60)} 小时${m % 60 ? ` ${m % 60} 分钟` : ""}` : `${Math.floor(m / 1440)} 天${Math.floor((m % 1440) / 60) ? ` ${Math.floor((m % 1440) / 60)} 小时` : ""}`),
    downFor: (t: string) => `不可用 ${t}`, lateFor: (t: string) => `晚了 ${t}`, open: "打开 Nichedawn", feed: "Atom 订阅源", join: "，",
  },
};

const clock = (at: number) => new Date(at).toISOString().slice(11, 16);
const full = (at: number) => `${utcDay(at)} ${clock(at)} UTC`;
const minutes = (ms: number) => Math.max(1, Math.round(ms / 60_000));

/** The site's colours, light and dark by the system's setting. */
export const colours = (sheet: string) => {
  const block = (sel: string) => { const at = sheet.indexOf(`${sel}{`); if (at < 0) throw new Error(`web/app.css: no ${sel} rule`); return sheet.slice(at + sel.length, sheet.indexOf("}", at) + 1); };
  return `:root${block(":root")}@media (prefers-color-scheme:dark){:root${block(':root[data-theme="dark"]')}}`;
};

/** A share of good checks in per cent, never rounded up: 100 means that not one was bad. */
export const share = (checks: number, bad: number) => (bad <= 0 ? "100" : (Math.floor((Math.max(0, checks - bad) / checks) * 1e4) / 100).toFixed(2));

export type Overall = keyof (typeof WORDS)["en"]["all"];
export function overall(k: Known, at: number): Overall {
  if (!k.now.length) return "none";
  if (at - Math.max(...k.now.map((n) => n.at)) > STATUS.staleMs) return "unknown";
  const is = (state: State) => k.now.filter((n) => n.state === state).map((n) => n.part);
  return is("down").includes("site") ? "down" : is("down").length ? "some" : is("late").length ? "late" : "up";
}

/** One outage usually takes several parts with it: incidents of a kind that overlap, or are two minutes apart, are told as one. Newest first. */
export interface Outage { parts: Part[]; start: number; end: number | null; state: State }
export function outages(list: Incident[]): Outage[] {
  const out: Outage[] = [];
  for (const i of [...list].sort((a, b) => a.start - b.start)) {
    const o = out.filter((x) => x.state === i.state && (x.end === null || i.start - x.end <= 120_000)).pop();
    if (!o) { out.push({ parts: [i.part], start: i.start, end: i.end, state: i.state }); continue; }
    if (!o.parts.includes(i.part)) o.parts.push(i.part);
    o.end = o.end === null || i.end === null ? null : Math.max(o.end, i.end);
  }
  for (const o of out) o.parts.sort((a, b) => PARTS.indexOf(a) - PARTS.indexOf(b));
  return out.reverse();
}

function told(o: Outage, l: Lang) {
  const w = WORDS[l], end = o.end;
  return { title: w.what(o.parts.map((p) => w.parts[p]), o.state),
    when: end === null ? w.going(full(o.start)) : `${utcDay(o.start)} ${clock(o.start)}–${utcDay(end) === utcDay(o.start) ? "" : `${utcDay(end)} `}${clock(end)} UTC${w.join}${w.long(minutes(end - o.start))}` };
}

const row = (part: Part, k: Known, l: Lang, at: number, stale: boolean) => {
  const w = WORDS[l], now = k.now.find((n) => n.part === part), mine = new Map<string, Day>(k.days.filter((d) => d.part === part).map((d) => [d.day, d]));
  const sum = [...mine.values()].reduce((a, d) => ({ checks: a.checks + d.checks, bad: a.bad + (part === "scan" ? d.late : d.down) }), { checks: 0, bad: 0 });
  const kept = sum.checks ? (part === "scan" ? w.onTime : w.up)(share(sum.checks, sum.bad), mine.size) : w.noChecks;
  const bars = Array.from({ length: STATUS.days }, (_, i) => {
    const day = utcDay(at - (STATUS.days - 1 - i) * 86400_000), d = mine.get(day), old = i < STATUS.days - 30 ? " old" : "";
    const said = !d ? w.noChecks : d.down ? w.downFor(w.long(d.down)) : d.late ? w.lateFor(w.long(d.late)) : w.state.up;
    const cls = !d ? "" : d.down > 60 ? " most" : d.down > 20 ? " much" : d.down || d.late ? " some" : " up";
    return html`<i class="d${cls}${old}" data-l="${day}${w.join}${said}"></i>`;
  });
  return html`<li><div class="row"><h2>${w.parts[part]}</h2>${now && !stale && html`<span class="state"><i class="dot ${now.state}"></i>${w.state[now.state]}</span>`}</div>
<div class="bars" role="img" aria-label="${kept}">${bars}<span class="cap"><span><span class="long">${w.ago(STATUS.days)}</span><span class="short">${w.ago(30)}</span></span><span>${kept}</span><span>${w.today}</span></span></div></li>`;
};

export function statusPage(k: Known, l: Lang, home: string, at: number): string {
  const w = WORDS[l], all = overall(k, at), stale = all === "unknown", list = outages(k.incidents), last = Math.max(0, ...k.now.map((n) => n.at));
  const began = k.days.map((d) => d.day).sort()[0] ?? "", dot = { up: "up", some: "down", down: "down", late: "late", unknown: "", none: "" }[all];
  return "<!doctype html>\n" + html`<html lang="${w.tag}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta http-equiv="refresh" content="60">
<title>${w.all[all]} | ${w.title}</title><meta name="description" content="${w.title}">
<link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="alternate" type="application/atom+xml" title="${w.title}" href="${l === "zh" ? "/zh" : ""}/feed.xml">
<style>${raw(colours(siteCss) + css)}</style></head>
<body><div class="wrap">
<header class="top"><a class="brand" href="${home}"><img src="/icon.svg" alt="">${w.title}</a><a href="${l === "zh" ? "/" : "/zh"}" lang="${w.otherTag}" hreflang="${w.otherTag}">${w.other}</a></header>
<main><div class="head"><h1><i class="dot ${dot}"></i>${w.all[all]}</h1>${last > 0 && html`<p>${w.checked(stale ? full(last) : `${clock(last)} UTC`)}</p>`}</div>
<ul class="parts">${PARTS.map((p) => row(p, k, l, at, stale))}</ul>
<section class="past"><h2>${w.past}</h2>${list.length ? html`<ul>${list.map((o) => { const t = told(o, l); return html`<li><h3>${t.title}</h3><p>${t.when}</p></li>`; })}</ul>` : html`<p>${w.none(began)}</p>`}</section></main>
<footer class="foot"><a href="${home}">${w.open}</a><a href="${l === "zh" ? "/zh" : ""}/feed.xml">${w.feed}</a></footer>
</div></body></html>
`.value;
}

/** An entry for each outage; it changes once, when the outage ends. */
export function statusFeed(k: Known, l: Lang, origin: string): string {
  const w = WORDS[l], base = origin + (l === "zh" ? "/zh" : "/"), list = outages(k.incidents).slice(0, 50), iso = (t: number) => new Date(t).toISOString();
  const newest = Math.max(0, ...list.map((o) => o.end ?? o.start));
  return html`${raw('<?xml version="1.0" encoding="utf-8"?>')}
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${w.tag}"><title>${w.title}</title><id>${origin}/feed/${l}</id><link href="${base}"/><author><name>Nichedawn</name></author><updated>${iso(newest)}</updated>
${list.map((o) => { const t = told(o, l); return html`<entry><id>${origin}/incident/${l}/${o.start}</id><title>${t.title}</title><published>${iso(o.start)}</published><updated>${iso(o.end ?? o.start)}</updated><link href="${base}"/><summary>${t.when}</summary></entry>
`; })}</feed>
`.value;
}
