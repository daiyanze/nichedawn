/**
 * The side panel. It follows the active tab of its window: on a store search it shows Nichedawn's
 * reading of the searched term (screen one), anywhere else the terms the newest scan found (screen two)
 * with a box to check any term. It reads the tab's address only, and Chrome
 * gives it the address of store pages alone (manifest.json host_permissions), never the page.
 *
 * Opened as a normal page with ?url=<address> (sidepanel.html?url=...), it shows what the panel would
 * show for that address and does not follow tabs: for previews and screenshots.
 */
import * as api from "./api";
import { ApiError } from "./api";
import { DayCache, type Area } from "./cache";
import { INSTALLED, SITE } from "./config";
import { Data } from "./data";
import { SampleData } from "./sample";
import { compare, readInstalled, type Found, type Installed, type Report } from "./installed";
import { days, langOf, mineRest, termCount, windowLeft, num, pct, siteText, statusLabel, users, verdictLabel, WORDS, type Lang } from "./i18n";
import type { Reading } from "./model";
import { compact, siteOf, sitesFile, sitesPage, type Site, type SiteRow } from "./sites";
import { tokenIn, TokenStore } from "./token";
import { cleanWords, placeOf, type Place } from "./url";
import { buildBrief, conclusion, itemUrl, termUrl } from "./words";
import type { Status } from "../../src/score";
import type { NewTerm } from "../../src/termlist";
import type { VerdictKind } from "../../src/types";
import { ic, type IconName } from "../../web/components/icons";
import { statusCls, termChart } from "../../web/components/termchart";

/** Shown by the site as a page (not installed): the site's own language and theme choices apply, kept in its localStorage. */
const kept = (k: string) => { if (INSTALLED) return null; try { return localStorage.getItem(k); } catch { return null; } };
const L: Lang = kept("lang") === "zh" ? "zh" : kept("lang") ? "en" : langOf(globalThis.chrome?.i18n?.getUILanguage?.() ?? navigator.language);
{ const t = kept("theme"); if (t === "dark" || t === "light") document.documentElement.dataset.theme = t; }
const W = WORDS[L];
document.documentElement.lang = L === "zh" ? "zh-Hans" : "en";

/** As a page there is no chrome.storage: answers are kept for as long as the page is open. */
function memory(): Area {
  const m = new Map<string, unknown>();
  return {
    get: async (keys) => Object.fromEntries((keys ?? [...m.keys()]).filter((k) => m.has(k)).map((k) => [k, m.get(k)])),
    set: async (items) => { for (const [k, v] of Object.entries(items)) m.set(k, v); },
    remove: async (keys) => { for (const k of keys) m.delete(k); },
  };
}
const area: Area = INSTALLED ? chrome.storage.local : memory();
const cache = new DayCache(area);
/** On the site's landing page (?sample): made-up keywords, said to be, and no links to pages they do not have. */
const SAMPLE = INSTALLED || new URLSearchParams(location.search).has("sample");
const data: Pick<Data, "lookup" | "live" | "trend" | "today"> = SAMPLE ? new SampleData("sample.json") : new Data(cache);
/** Slid in over a web page: the website it was opened on. Null in the side panel. */
const HERE = new URLSearchParams(location.search).get("site");
const shut = () => void chrome.runtime.sendMessage("shut");
const mine = new TokenStore(area);
api.useToken(() => mine.get());
const root = document.getElementById("app")!;

type Kid = Node | string | false | null | undefined;
function h(tag: string, attrs: Record<string, string | boolean | ((e: Event) => void)> = {}, ...kids: Kid[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === "function") el.addEventListener(k, v);
    else if (v === true) el.setAttribute(k, "");
    else if (v !== false) el.setAttribute(k, v);
  }
  for (const k of kids) if (k !== false && k !== null && k !== undefined) el.append(k);
  return el;
}
const out = (href: string, ...kids: Kid[]) => h("a", { href, target: "_blank", rel: "noopener" }, ...kids);

/** Markup this file wrote itself (the site's icon set, the mark), never text from the data. */
const svg = (markup: string): Node => document.createRange().createContextualFragment(markup);
const icon = (name: IconName) => svg(ic(name));
const MARK = '<svg class="mark" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" fill="#0b0b0b" rx="14"/><g transform="translate(32 92) scale(1.7)"><path d="M-5.4 -33H5.4L6.7 -25.6H-6.7z" fill="#ff7a1a"/><g transform="translate(0 -31) rotate(0)"><circle cx="-8" cy="-10" r="2.4" fill="#c9540a"/><circle cx="8" cy="-10" r="2.4" fill="#c9540a"/><ellipse cx="0" cy="-8" rx="8.6" ry="8" fill="#ff7a1a"/><ellipse cx="-3.7" cy="-9.4" rx="2.8" ry="3.3" fill="#0b0b0b"/><circle cx="-3.1" cy="-10.3" r="1.05" fill="#fff"/><ellipse cx="3.7" cy="-9.4" rx="2.8" ry="3.3" fill="#0b0b0b"/><circle cx="4.4" cy="-10.3" r="1.05" fill="#fff"/><ellipse cx="0" cy="-4.2" rx="3.1" ry="2.4" fill="#fff"/><ellipse cx="0" cy="-5.2" rx="1.25" ry=".9" fill="#0b0b0b"/></g></g><path d="M9 50.5h46" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/><rect x="18.5" y="44" width="8" height="9" rx="4" fill="#c9540a" stroke="#0b0b0b" stroke-width="1.5"/><rect x="37.5" y="44" width="8" height="9" rx="4" fill="#c9540a" stroke="#0b0b0b" stroke-width="1.5"/></svg>';

/** A status or a verdict is a coloured dot and plain words, as on the site: no capsule, no fill. */
const chip = (s: Status) => h("span", { class: `chip ${statusCls(s)}` }, h("i", { "aria-hidden": "true" }), statusLabel(s, L));
const VERDICT_CLASS: Record<VerdictKind, string> = { GO: "go", WATCH: "watch", SKIP: "skip" };
const verdictChip = (v: VerdictKind) => h("span", { class: `chip v-${VERDICT_CLASS[v] ?? "skip"}` }, h("i", { "aria-hidden": "true" }), verdictLabel(v, L));

/** What the panel shows, and why: the tab's address, or a term typed in the box. */
type View = { screen: "term"; term: string; typed: boolean } | { screen: "unreadable"; typed: string } | { screen: "today" } | { screen: "installed" } | { screen: "site"; site: string };
let view: View = { screen: "today" };
/** bumped on every new view, so an answer for an old one is dropped */
let seq = 0;

function header(back: boolean): HTMLElement {
  return h("header", {},
    h("span", { class: "brand" }, svg(MARK), W.brand, SAMPLE && h("span", { class: "sample sub" }, W.sample)),
    back ? h("button", { class: "back", type: "button", click: () => show({ screen: "today" }) }, icon("left"), view.screen === "site" && way === "A" ? T.sites : W.back)
      // the site's copy of the panel has no extensions to read
      : INSTALLED && HERE === null && view.screen === "today" && h("button", { class: "back way", type: "button", click: () => show({ screen: "installed" }) }, W.mine),
    HERE !== null && h("button", { class: "back shut", type: "button", "aria-label": T.close, title: T.close, click: shut }, icon("close")));
}

/** Shown where the data needs a login: how to get a token, and the box to paste it in. */
function connectView(again: () => void): HTMLElement {
  const input = h("input", { type: "password", id: "token", autocomplete: "off", spellcheck: "false", placeholder: "nd_…", required: true }) as HTMLInputElement;
  const said = h("p", { class: "bad", role: "alert" }), btn = h("button", { class: "btn", type: "submit" }, W.connectBtn);
  const form = h("form", { class: "paste" }, input, btn);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const token = tokenIn(input.value);
    if (!token) { said.textContent = W.connectShape; return; }
    btn.setAttribute("disabled", "");
    said.textContent = "";
    await mine.set(token);
    api.forget();
    try {
      await api.days();
      again();
    } catch (err) {
      const f = failure(err);
      if (f.kind === "login") await mine.drop();
      said.textContent = f.kind === "login" ? W.connectBad : f.kind === "offline" ? W.offline : W.error;
      btn.removeAttribute("disabled");
    }
  });
  return h("section", { class: "connect" },
    h("div", { class: "head" }, h("h1", {}, W.connect), h("p", { class: "sub" }, W.connectWhy)),
    h("ol", {},
      h("li", {}, h("span", {}, W.connectOpen), out(`${SITE}/app/account`, W.connectGo, icon("external"))),
      h("li", {}, h("label", { for: "token" }, W.connectPaste), form, said)),
    h("p", { class: "sub" }, W.connectKept));
}

/** The check of the person's own extensions, before it: what it does, and the button that makes Chrome ask. */
function mineView(): HTMLElement {
  const said = h("p", { class: "note", role: "status" });
  const go = h("button", { class: "btn", type: "button", click: async () => {
    said.textContent = "";
    try {
      const list = await readInstalled();
      if (list) void showInstalled(list);
      else said.textContent = W.mineNo;
    } catch (e) {
      said.textContent = `${W.mineFail} (${String((e as Error)?.message ?? e)})`;
    }
  } }, W.mineGo);
  return h("article", { class: "reading mine" }, h("h1", {}, W.mine), h("p", {}, W.mineWhy), h("p", { class: "sub" }, W.mineAsk), go, said);
}

/** Compares the list with the store's and shows the result. A failed download is tried again with the same list, without asking Chrome again. */
async function showInstalled(list: Installed[]): Promise<void> {
  view = { screen: "installed" };
  const n = ++seq;
  paint(true, state("loading"));
  try {
    const store = await api.listed();
    if (n === seq) paint(true, reportView(compare(list, store, chrome.runtime.id)));
  } catch (e) {
    if (n !== seq) return;
    const f = failure(e), again = () => void showInstalled(list);
    paint(true, f.kind === "login" ? connectView(again) : state(f.kind, again, detailOf(f)));
  }
}

function reportView(r: Report): HTMLElement {
  // the name opens Chrome's own page of that extension, where it can be turned off or removed
  const line = (x: Found, ...right: Kid[]) => h("li", {},
    h("button", { class: "nm link", type: "button", translate: "no", title: x.name, click: () => void chrome.tabs.create({ url: `chrome://extensions/?id=${x.id}` }) }, x.name),
    h("span", { class: "facts sub" }, !x.enabled && h("span", {}, W.off), ...right));
  const rest = mineRest(r.fine, r.elsewhere, L);
  return h("article", { class: "reading" },
    h("div", { class: "head" }, h("h1", {}, W.mine), !r.missing.length && !r.old.length && h("p", { class: "sub" }, W.mineFine)),
    r.missing.length ? h("section", {}, h("h2", {}, `${W.missing} (${num(r.missing.length, L)})`), h("p", { class: "sub small" }, W.missingWhy),
      h("ul", { class: "rivals own" }, ...r.missing.map((x) => line(x, out(`https://chromewebstore.google.com/detail/${x.id}`, W.storePage))))) : null,
    r.old.length ? h("section", {}, h("h2", {}, `${W.old} (${num(r.old.length, L)})`),
      h("ul", { class: "rivals own" }, ...r.old.map((x) => line(x, h("span", { class: "num" }, x.updated))))) : null,
    h("div", { class: "foot" }, ...rest.map((s) => h("p", {}, s)), h("p", {}, `${W.mineList} ${r.day}`), h("p", {}, W.mineSent)));
}

/** Under today's list, once a token is kept: a way to take it out again. */
function connectedLine(): HTMLElement {
  const line = h("p", { class: "facts sub", hidden: true }, h("span", {}, W.connected),
    h("button", { class: "link", type: "button", click: async () => { await mine.drop(); await area.remove(Object.keys(await area.get(null)).filter((k) => k.startsWith("c:"))); api.forget(); void show({ screen: "today" }); } }, W.disconnect));
  void mine.get().then((t) => { line.hidden = !t; });
  return line;
}

function state(kind: "loading" | ApiError["kind"], retry?: () => void, detail = ""): HTMLElement {
  if (kind === "loading") return h("div", { class: "state", role: "status" }, h("div", { class: "skel" }, h("i"), h("i"), h("i")), h("p", { class: "sub" }, `${W.loading}…`));
  const msg = kind === "offline" ? W.offline : kind === "busy" ? W.busyApi : kind === "spent" ? W.spent : kind === "stopped" ? W.stopped : `${W.error}${detail ? ` (${detail})` : ""}`;
  return h("div", { class: `state ${kind}`, role: "alert" }, h("p", {}, msg), retry && kind !== "busy" && kind !== "spent" && kind !== "stopped" && h("button", { class: "ghost", type: "button", click: retry }, W.retry));
}
const failure = (e: unknown) => (e instanceof ApiError ? e : new ApiError("error", 0, String((e as Error)?.message ?? e)));
const detailOf = (e: ApiError) => [e.status ? `HTTP ${e.status}` : "", e.message !== e.kind ? e.message : ""].filter(Boolean).join(": ");

/** One line of the reading: the label, the value, and a quieter note on the right. Said once, aligned, no boxes. */
function row(label: string, value: Kid, note?: string | null, lead = false): Node[] {
  return [h("dt", {}, label), h("dd", {}, h("span", { class: lead ? "v lead" : "v" }, value), note ? h("span", { class: "s" }, note) : null)];
}
/** Width the trend is drawn at: the panel's content width, so its 11px labels stay 11px. */
const CHART_W = 388;

/**
 * The term's trend, drawn by the site's own chart (web/termchart.ts): users of the new entrants as a
 * smooth area, and under it one band segment a day in that day's status colour. The space is kept
 * while it loads so nothing below it jumps; a term with fewer than two readings shows no chart.
 */
function trendView(term: string, n: number): HTMLElement {
  const read = h("span", { class: "facts sub" });
  const box = h("div", { class: "chart", role: "img", "aria-label": W.trendAria });
  const sec = h("section", { class: "trend" }, h("div", { class: "hrow" }, h("h2", {}, W.trend), read), box);
  void data.trend(term).then((days) => {
    if (n !== seq) return;
    const vals = days.filter((d) => d.v !== undefined);
    if (vals.length < 2) return sec.remove();
    box.replaceChildren(svg(termChart(days, (v) => num(v, L), CHART_W)));
    const last = vals[vals.length - 1];
    const say = (day: string, v?: string, st?: string) => read.replaceChildren(...[day, v, st].filter(Boolean).map((x) => h("span", {}, x!)));
    const rest = () => say(last.day, num(last.v!, L), last.status ? statusLabel(last.status as Status, L) : "");
    rest();
    box.addEventListener("pointerover", (e) => {
      const t = e.target as Element;
      if (t.classList.contains("hit")) say(t.getAttribute("data-l") ?? "", t.getAttribute("data-v") ?? "");
      else if (t.classList.contains("sb")) say(t.getAttribute("data-v") ?? "", "", statusLabel((t.getAttribute("data-l") ?? "").split(",")[0] as Status, L));
    });
    box.addEventListener("pointerleave", rest);
  }).catch(() => { if (n === seq) sec.remove(); });
  return sec;
}

function readingView(r: Reading): HTMLElement {
  const left = r.daysLeft === null ? "–" : r.daysLeft > 0 ? windowLeft(r.daysLeft, L) : W.closed;
  const growth = r.growth ? `${pct(r.growth.pct)} ${L === "zh" ? `/ ${days(r.growth.days, L)}` : `in ${days(r.growth.days, L)}`}`
    : r.pace > 0 ? `+${num(r.pace, L)}${W.perDay}` : undefined;
  const label = h("span", {}, W.copyBrief);
  const copy = h("button", { class: "btn", type: "button" }, icon("copy"), label);
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(buildBrief(r, L));
      label.textContent = W.copied;
    } catch {
      label.textContent = W.copyFailed;
    }
    setTimeout(() => (label.textContent = W.copyBrief), 1600);
  });
  const note = [r.partial && W.partial, r.busy && W.busy].filter(Boolean) as string[];
  return h("article", { class: "reading" },
    h("div", { class: "head" }, h("h1", { translate: "no" }, r.term), chip(r.status)),
    h("dl", { class: "kv" },
      ...row(W.verdict, verdictChip(r.verdict), null, true),
      ...row(W.daysLeft, left, null, true),
      ...row(W.early, h("span", {}, `${r.early}`, h("span", { class: "sub" }, " /100"))),
      ...row(W.age, r.age === null ? "–" : days(r.age, L), r.firstSeen ? `${W.firstSeen} ${r.firstSeen}` : W.noEntrant),
      ...row(W.entrants, num(r.entrants, L), W.entrantsSub),
      ...row(W.leader, r.leader ? users(r.leader.users, L) : "–", growth)),
    h("p", { class: "concl" }, conclusion(r, L)),
    trendView(r.term, seq),
    note.length ? h("p", { class: "note" }, note.join(L === "zh" ? "；" : "; ")) : null,
    r.rivals.length ? h("section", {},
      h("h2", {}, W.rivals),
      h("ul", { class: "rivals" }, ...r.rivals.map((x) => h("li", {},
        SAMPLE ? h("span", { class: "nm", translate: "no", title: x.name }, x.name) : out(itemUrl(x.id), h("span", { class: "nm", translate: "no", title: x.name }, x.name)),
        h("span", { class: "n" }, num(x.users, L)),
        x.launched ? h("span", { class: "sub" }, `${W.launched} ${x.launched}`) : null)))) : null,
    h("div", { class: "acts" }, copy, out(SAMPLE ? `${SITE}/app/terms` : termUrl(r.term), W.fullTrend, icon("external"))),
    h("div", { class: "foot" },
      r.weak.length ? h("p", {}, siteText(r.weak[0], L)) : null,
      h("p", {}, `${r.source === "scan" ? W.fromScan : W.fromLive} ${r.day}`)));
}

function noneView(term: string, n: number, err?: ApiError): HTMLElement {
  const btn = h("button", { class: "btn", type: "button" }, W.liveCheck);
  if (!SAMPLE) void api.checks().then((yes) => { if (!yes) btn.remove(); });
  btn.addEventListener("click", async () => {
    btn.setAttribute("disabled", "");
    btn.textContent = `${W.loading}…`;
    try {
      const reading = await data.live(term);
      if (n === seq) paint(view.screen === "term" && view.typed, readingView(reading));
    } catch (e) {
      if (n === seq && failure(e).kind === "login") paint(false, connectView(() => show(view)));
      else if (n === seq) paint(view.screen === "term" && view.typed, noneView(term, n, failure(e)));
    }
  });
  return h("article", { class: "reading" },
    h("div", { class: "head" }, h("h1", { translate: "no" }, term), h("p", { class: "sub" }, W.noRecord)),
    h("div", { class: "none" }, h("p", {}, W.noRecordSub), btn),
    err ? state(err.kind, undefined, detailOf(err)) : null);
}

function todayView(list: { day: string | null; n: number; terms: NewTerm[] }): HTMLElement {
  return h("section", { class: "today" },
    h("div", { class: "hrow" }, h("h2", {}, W.today), list.day ? h("span", { class: "facts sub" }, h("span", {}, list.day), h("span", {}, termCount(list.n, L))) : null),
    list.terms.length ? h("div", {},
      h("div", { class: "cols", "aria-hidden": "true" }, h("span", {}, W.colTerm), h("span", {}, W.colAge), h("span", {}, W.entrants), h("span", {}, W.colLeft)),
      h("ul", { class: "terms" }, ...list.terms.map((t) => {
        const left = t.daysLeft === null ? "–" : t.daysLeft > 0 ? days(t.daysLeft, L) : W.closed;
        return h("li", {},
          h("button", { type: "button", click: () => show({ screen: "term", term: t.term, typed: true }) },
            h("span", { class: "t", translate: "no" }, t.term),
            h("span", { class: "c" }, h("span", { class: "sr" }, `${W.age} `), t.age === null ? "–" : days(t.age, L)),
            h("span", { class: "c" }, h("span", { class: "sr" }, `${W.entrants} `), num(t.entrants, L)),
            h("span", { class: t.daysLeft !== null && t.daysLeft > 0 ? "c" : "c off" }, h("span", { class: "sr" }, `${W.daysLeft} `), left),
            chip(t.status)));
      })))
      : h("p", { class: "sub emptyline" }, W.todayNone));
}

function searchBox(): HTMLElement {
  const input = h("input", { type: "search", placeholder: way === "C" ? T.anyHint : W.searchHint, "aria-label": W.search, autocomplete: "off", spellcheck: "false", "aria-keyshortcuts": "/" }) as HTMLInputElement;
  input.addEventListener("keydown", (e) => {
    if ((e as KeyboardEvent).key !== "Enter" || (e as KeyboardEvent).isComposing) return;
    if (way === "C" && /^\S+\.\S+$/.test(input.value.trim())) return void show({ screen: "site", site: input.value.trim() });
    const term = cleanWords(input.value);
    if (term) show({ screen: "term", term, typed: true });
    else if (input.value.trim()) show({ screen: "unreadable", typed: input.value.trim() });
  });
  return h("div", { class: "search" }, icon("search"), input, h("kbd", { "aria-hidden": "true" }, "/"));
}

// ---------------------------------------------------------------- the preview of three ways to show extensions by website

type Way = "A" | "B" | "C";
const way = "A" as Way;
let tab: "terms" | "sites" = "sites";
const T = L === "zh"
  ? { terms: "关键词", sites: "网站", siteHint: "输入一个网站", anyHint: "关键词或网站", most: "用户最多的网站", users: "用户", n: "插件", share: "最大占比", recent: "90 天内新增", growing: "在增长", updated: "最大的上次更新", top: "最大", next: "第 2 到 5 名", rest: "其余", full: "看完整数据", close: "关闭", made: "个插件为这个网站制作", people: "用户", biggest: "用户最多的插件", now: "当前网站", none: "样本里没有这个网站的插件", ask: "点浏览器工具栏上的 Nichedawn 图标，看这个网站的插件", count: (n: number) => `${num(n, L)} 个插件`, A: "A 标签", B: "B 当前网站", C: "C 搜索框", sample: "预览方案" }
  : { terms: "Terms", sites: "Websites", siteHint: "Type a website", anyHint: "A term or a website", most: "Most users", users: "Users", n: "Extensions", share: "Biggest", recent: "New in 90 days", growing: "Growing", updated: "Biggest updated", top: "Biggest", next: "Next 4", rest: "Others", full: "See everything", close: "Close", made: "extensions made for this website", people: "users", biggest: "Most used", now: "This website", none: "The sample has no extension for this website", ask: "Click the Nichedawn icon in the toolbar to see this website", count: (n: number) => `${num(n, L)} ${n === 1 ? "extension" : "extensions"}`, A: "A Tabs", B: "B This website", C: "C One box", sample: "Preview" };

function siteCard(site: string, f: Site | null): HTMLElement {
  if (!f) return h("section", { class: "site" }, h("h1", { translate: "no" }, site), h("p", { class: "sub" }, T.none));
  const pc = f.share.map((v) => (f.users ? Math.round((v / f.users) * 100) : 0)), old = f.top.updated ? Math.floor((Date.now() - Date.parse(f.top.updated)) / 864e5) : null;
  const key = [T.top, T.next, T.rest].map((t, i) => (f.share[i] || !i ? h("span", {}, h("i", { class: `p${i}` }), `${t} ${pc[i]}%`) : null));
  const fact = (v: Kid, t: string) => h("div", {}, h("dt", {}, t), h("dd", {}, v));
  return h("section", { class: "site" },
    h("h1", { translate: "no" }, f.site),
    h("p", { class: "hero" }, h("b", {}, num(f.n, L)), h("span", {}, T.made)),
    h("div", { class: "split", "aria-hidden": "true" }, ...f.share.map((v, i) => (v || !i ? h("i", { class: `p${i}`, style: `flex-grow:${Math.max(v, 1)}` }) : null))),
    h("div", { class: "skey" }, ...key),
    h("dl", { class: "sfacts" }, fact(num(f.recent, L), T.recent), fact(num(f.growing, L), T.growing), fact(old === null ? "–" : days(old, L), T.updated)),
    h("div", { class: "tops" }, h("div", { class: "cols", "aria-hidden": "true" }, h("span", {}, T.biggest), h("span", {}, T.people)),
      h("ol", {}, ...f.items.slice(0, 5).map((x) => h("li", {}, out(`https://chromewebstore.google.com/detail/${x.id}`, x.name), h("span", { class: "num" }, compact(x.users)), h("i", { "aria-hidden": "true", style: `width:${Math.max(1, (x.users / Math.max(1, f.items[0]!.users)) * 100)}%` }))))),
    h("div", { class: "acts" }, h("a", { class: "btn", href: sitesPage(f.site), target: "_blank", rel: "noopener" }, T.full, icon("external"))));
}
const siteList = (rows: SiteRow[]) => h("section", { class: "today sites" },
  h("div", { class: "cols", "aria-hidden": "true" }, h("span", {}, T.most), h("span", {}, T.users), h("span", {}, T.n), h("span", {}, T.share)),
  h("ul", { class: "terms" }, ...rows.map((r) => h("li", {}, h("button", { type: "button", click: () => show({ screen: "site", site: r.site }) },
    h("span", { class: "t", translate: "no" }, r.site), h("span", { class: "c" }, compact(r.users)), h("span", { class: "c" }, num(r.n, L)),
    h("span", { class: "mini", title: `${r.share}%` }, h("i", { style: `width:${r.share}%` })))))));
function siteBox(value = ""): HTMLElement {
  const input = h("input", { type: "search", placeholder: T.siteHint, "aria-label": T.siteHint, autocomplete: "off", spellcheck: "false", value }) as HTMLInputElement;
  input.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Enter" && !(e as KeyboardEvent).isComposing && input.value.trim()) void show({ screen: "site", site: input.value.trim() }); });
  return h("div", { class: "search" }, icon("globe"), input, h("kbd", { "aria-hidden": "true" }, "/"));
}
const tabs = () => h("div", { class: "ptabs", role: "tablist" }, ...(["sites", "terms"] as const).map((t) => h("button", { type: "button", role: "tab", "aria-selected": String(t === tab), click: () => { tab = t; void show({ screen: "today" }); } }, T[t])));

/** The website of the tab, when Chrome tells it: after a click on the toolbar icon, until the tab leaves that website. */
async function siteNow(): Promise<string | null> {
  const win = await chrome.windows.getCurrent(), [t] = await chrome.tabs.query({ active: true, windowId: win.id });
  return t?.url && /^https?:/.test(t.url) ? new URL(t.url).hostname.replace(/^www\./, "") : null;
}
let shown: string | null = null;
async function nowSection(): Promise<HTMLElement> {
  const site = shown = await siteNow();
  return h("div", { class: "now" }, h("h2", {}, T.now), site ? siteCard(site, siteOf(await sitesFile(), site)) : h("p", { class: "ask" }, icon("globe"), h("span", {}, T.ask)));
}

function paint(back: boolean, ...body: Kid[]): void {
  root.replaceChildren(header(back), ...body.filter((x): x is Node | string => !!x));
}

async function show(v: View): Promise<void> {
  view = v;
  const n = ++seq;
  const back = v.screen !== "today" && (v.screen !== "term" || v.typed);
  if (v.screen === "unreadable") return paint(back, h("article", { class: "reading" }, h("div", { class: "head" }, h("h1", {}, v.typed), h("p", { class: "sub" }, W.unreadable))));
  if (v.screen === "installed") return paint(back, mineView());
  if (v.screen === "site") {
    const f = siteOf(await sitesFile(), v.site);
    if (n === seq) paint(true, way === "A" ? tabs() : null, way === "A" ? siteBox(v.site) : searchBox(), siteCard(v.site, f));
    return;
  }
  if (v.screen === "today" && way === "A" && tab === "sites") {
    const file = await sitesFile(), f = HERE ? siteOf(file, HERE) : null;
    if (n === seq) paint(false, tabs(), siteBox(), HERE ? siteCard(HERE, f) : null, f ? null : siteList(file.board));
    return;
  }
  if (v.screen === "today") {
    const box = h("div", { class: "pbox" }, way === "A" ? tabs() : null, searchBox(), way === "B" ? await nowSection() : null);
    paint(false, box, state("loading"));
    try {
      const list = await data.today();
      if (n === seq) paint(false, box, todayView(list), connectedLine());
    } catch (e) {
      if (n === seq) { const f = failure(e); paint(false, ...(f.kind === "login" ? [connectView(() => show(v))] : [box, state(f.kind, () => show(v), detailOf(f))])); }
    }
    return;
  }
  paint(back, state("loading"));
  try {
    const found = await data.lookup(v.term);
    if (n !== seq) return;
    paint(back, found.kind === "reading" ? readingView(found.reading) : noneView(v.term, n));
  } catch (e) {
    if (n === seq && failure(e).kind === "login") paint(back, connectView(() => show(v)));
    else if (n === seq) { const f = failure(e); paint(back, h("div", { class: "head" }, h("h1", { translate: "no" }, v.term)), state(f.kind, () => show(v), detailOf(f))); }
  }
}

// "/" puts the cursor in the box, as on the site
window.addEventListener("keydown", (e: KeyboardEvent) => {
  if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || (e.target as Element)?.closest?.("input,textarea")) return;
  const box = root.querySelector<HTMLInputElement>(".search input");
  if (box) { e.preventDefault(); box.focus(); }
});

function follow(p: Place): void {
  if (p.kind === "search") {
    if (view.screen === "term" && !view.typed && view.term === p.term) return;
    void show({ screen: "term", term: p.term, typed: false });
  } else if (p.kind === "search-unreadable") void show({ screen: "unreadable", typed: p.typed });
  // the report stays while the person goes through Chrome's pages of those extensions
  else if (way === "B") void siteNow().then((site) => { if (site !== shown && view.screen !== "installed") void show({ screen: "today" }); });
  else if (view.screen !== "today" && view.screen !== "installed" && view.screen !== "site") void show({ screen: "today" });
}

async function start(): Promise<void> {
  void cache.prune();
  if (HERE !== null) {
    window.addEventListener("keydown", (e: KeyboardEvent) => { if (e.key === "Escape" && !e.isComposing) shut(); });
    return show({ screen: "today" });
  }
  // the icon was clicked: Chrome now tells the website of this tab
  chrome.runtime?.onMessage.addListener((m) => { if (m === "icon" && way === "B") void show({ screen: "today" }); });
  const preview = new URLSearchParams(location.search).get("url");
  if (preview !== null) {
    view = { screen: "term", term: "", typed: false }; // so the first follow always paints
    return follow(placeOf(preview));
  }
  const win = await chrome.windows.getCurrent();
  const active = async () => (await chrome.tabs.query({ active: true, windowId: win.id }))[0]?.url;
  view = { screen: "term", term: "", typed: false };
  follow(placeOf(await active()));
  chrome.tabs.onActivated.addListener(async (i) => { if (i.windowId === win.id) follow(placeOf(await active())); });
  chrome.tabs.onUpdated.addListener((_id, change, tab) => {
    // Chrome tells the address of a store page only; leaving the store shows as a load without one
    if ((change.url || change.status === "loading") && tab.active && tab.windowId === win.id) follow(placeOf(tab.url));
  });
  // back online: a screen that failed for want of a network tries again
  addEventListener("online", () => { if (root.querySelector(".state.offline")) void show(view); });
}

// the box of any screen
void start();
