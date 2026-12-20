/**
 * The side panel. It follows the active tab of its window: on a store search it shows Nichedawn's
 * reading of the searched term (screen one), anywhere else the terms the newest scan found (screen two)
 * with a box to check any term. It reads the tab's address only (chrome.tabs), never the page.
 *
 * Opened as a normal page with ?url=<address> (sidepanel.html?url=...), it shows what the panel would
 * show for that address and does not follow tabs: for previews and screenshots.
 */
import { ApiError } from "./api";
import { DayCache } from "./cache";
import { Data } from "./data";
import { days, langOf, leftText, termCount, windowLeft, num, pct, siteText, statusLabel, users, WORDS, type Lang } from "./i18n";
import type { NewTerm, Reading } from "./model";
import { cleanWords, placeOf, type Place } from "./url";
import { buildBrief, conclusion, itemUrl, termUrl } from "./words";
import type { Status } from "../../src/score";

const L: Lang = langOf(globalThis.chrome?.i18n?.getUILanguage?.() ?? navigator.language);
const W = WORDS[L];
document.documentElement.lang = L === "zh" ? "zh-CN" : "en";

const area = chrome.storage.local;
const cache = new DayCache(area);
const data = new Data(cache);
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

const STATUS_CLASS: Record<Status, string> = { New: "new", Heating: "heat", Crowded: "crowd", Taken: "taken", "Suspected spam": "spam", Dormant: "dorm" };
const pill = (s: Status) => h("span", { class: `st ${STATUS_CLASS[s] ?? "dorm"}` }, h("i"), statusLabel(s, L));

/** What the panel shows, and why: the tab's address, or a term typed in the box. */
type View = { screen: "term"; term: string; typed: boolean } | { screen: "unreadable"; typed: string } | { screen: "today" };
let view: View = { screen: "today" };
/** bumped on every new view, so an answer for an old one is dropped */
let seq = 0;

function header(back: boolean): HTMLElement {
  return h("header", {},
    h("span", { class: "brand" }, h("i", { class: "sun", "aria-hidden": "true" }), W.brand),
    back && h("button", { class: "pillbtn", type: "button", click: () => show({ screen: "today" }) }, `‹ ${W.back}`));
}

function state(kind: "loading" | ApiError["kind"], retry?: () => void, detail = ""): HTMLElement {
  if (kind === "loading") return h("div", { class: "state", role: "status" }, h("div", { class: "skel" }, h("i"), h("i"), h("i")), h("p", { class: "sub" }, `${W.loading}…`));
  const msg = kind === "offline" ? W.offline : kind === "busy" ? W.busyApi : `${W.error}${detail ? ` (${detail})` : ""}`;
  return h("div", { class: `state ${kind}`, role: "alert" }, h("p", {}, msg), retry && kind !== "busy" && h("button", { class: "pillbtn", type: "button", click: retry }, W.retry));
}
const failure = (e: unknown) => (e instanceof ApiError ? e : new ApiError("error", 0, String((e as Error)?.message ?? e)));
const detailOf = (e: ApiError) => [e.status ? `HTTP ${e.status}` : "", e.message !== e.kind ? e.message : ""].filter(Boolean).join(": ");

function stat(label: string, value: string, sub?: string): HTMLElement {
  return h("div", { class: "stat" }, h("div", { class: "lab" }, label), h("div", { class: "val" }, value), sub ? h("div", { class: "sub" }, sub) : null);
}

function readingView(r: Reading): HTMLElement {
  const left = r.daysLeft === null ? "–" : r.daysLeft > 0 ? windowLeft(r.daysLeft, L) : W.closed;
  const growth = r.growth ? `${pct(r.growth.pct)} ${L === "zh" ? `/ ${days(r.growth.days, L)}` : `in ${days(r.growth.days, L)}`}`
    : r.pace > 0 ? `+${num(r.pace, L)}${W.perDay}` : undefined;
  const copy = h("button", { class: "btn", type: "button" }, W.copyBrief);
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(buildBrief(r, L));
      copy.textContent = W.copied;
    } catch {
      copy.textContent = W.copyFailed;
    }
    setTimeout(() => (copy.textContent = W.copyBrief), 1600);
  });
  const note = [r.partial && W.partial, r.busy && W.busy].filter(Boolean) as string[];
  return h("article", { class: "reading" },
    h("div", { class: "titlerow" }, h("h1", { translate: "no" }, r.term), pill(r.status)),
    h("div", { class: "big" }, stat(W.daysLeft, left), stat(W.early, `${r.early}`, "/ 100")),
    h("div", { class: "stats" },
      stat(W.age, r.age === null ? "–" : days(r.age, L), r.firstSeen ? `${W.firstSeen} ${r.firstSeen}` : W.noEntrant),
      stat(W.entrants, num(r.entrants, L), W.entrantsSub),
      stat(W.leader, r.leader ? users(r.leader.users, L) : "–", growth)),
    h("p", { class: "dated" }, `${r.source === "scan" ? W.fromScan : W.fromLive} ${r.day}`),
    h("p", { class: "concl" }, conclusion(r, L)),
    note.length ? h("p", { class: "note" }, note.join(L === "zh" ? "；" : "; ")) : null,
    r.rivals.length ? h("section", {},
      h("h2", {}, W.rivals),
      h("ul", { class: "rivals" }, ...r.rivals.map((x) => h("li", {},
        out(itemUrl(x.id), h("span", { class: "nm", translate: "no", title: x.name }, x.name)),
        h("span", { class: "n" }, num(x.users, L)),
        h("span", { class: "sub" }, x.launched ? `${W.launched} ${x.launched}` : ""))))) : null,
    h("div", { class: "acts" }, copy, out(termUrl(r.term), W.fullTrend)),
    r.weak.length ? h("p", { class: "sub open" }, siteText(r.weak[0], L)) : null);
}

function noneView(term: string, n: number, err?: ApiError): HTMLElement {
  const btn = h("button", { class: "btn", type: "button" }, W.liveCheck);
  btn.addEventListener("click", async () => {
    btn.setAttribute("disabled", "");
    btn.textContent = `${W.loading}…`;
    try {
      const reading = await data.live(term);
      if (n === seq) paint(view.screen === "term" && view.typed, readingView(reading));
    } catch (e) {
      if (n === seq) paint(view.screen === "term" && view.typed, noneView(term, n, failure(e)));
    }
  });
  return h("article", { class: "reading" },
    h("div", { class: "titlerow" }, h("h1", { translate: "no" }, term)),
    h("div", { class: "empty" }, h("p", { class: "strong" }, W.noRecord), h("p", { class: "sub" }, W.noRecordSub), btn),
    err ? state(err.kind, undefined, detailOf(err)) : null);
}

function todayView(list: { day: string | null; terms: NewTerm[] }): HTMLElement {
  return h("section", { class: "today" },
    h("div", { class: "hrow" }, h("h2", {}, W.today), h("span", { class: "sub" }, list.day ? `${list.day}${L === "zh" ? "，" : ", "}${termCount(list.terms.length, L)}` : "")),
    list.terms.length ? h("ul", { class: "terms" }, ...list.terms.map((t) => h("li", {},
      h("button", { type: "button", click: () => show({ screen: "term", term: t.term, typed: true }) },
        h("span", { class: "row1" }, h("span", { class: "t", translate: "no" }, t.term), pill(t.status)),
        h("span", { class: "row2" },
          h("span", {}, `${W.age} ${t.age === null ? "–" : days(t.age, L)}`),
          h("span", {}, `${W.entrants} ${num(t.entrants, L)}`),
          h("span", {}, t.daysLeft === null ? "" : t.daysLeft > 0 ? leftText(t.daysLeft, L) : W.windowClosed)))))) 
      : h("p", { class: "sub emptyline" }, W.todayNone));
}

function searchBox(): HTMLElement {
  const input = h("input", { type: "search", placeholder: W.searchHint, "aria-label": W.search, autocomplete: "off", spellcheck: "false" }) as HTMLInputElement;
  input.addEventListener("keydown", (e) => {
    if ((e as KeyboardEvent).key !== "Enter" || (e as KeyboardEvent).isComposing) return;
    const term = cleanWords(input.value);
    if (term) show({ screen: "term", term, typed: true });
    else if (input.value.trim()) show({ screen: "unreadable", typed: input.value.trim() });
  });
  return h("div", { class: "search" }, input);
}

function paint(back: boolean, ...body: Kid[]): void {
  root.replaceChildren(header(back), ...body.filter((x): x is Node | string => !!x));
}

async function show(v: View): Promise<void> {
  view = v;
  const n = ++seq;
  const back = v.screen !== "today" && (v.screen === "unreadable" || v.typed);
  if (v.screen === "unreadable") return paint(back, h("article", { class: "reading" }, h("div", { class: "titlerow" }, h("h1", {}, v.typed)), h("div", { class: "empty" }, h("p", { class: "strong" }, W.unreadable))));
  if (v.screen === "today") {
    const box = searchBox();
    paint(false, box, state("loading"));
    try {
      const list = await data.today();
      if (n === seq) paint(false, box, todayView(list));
    } catch (e) {
      if (n === seq) { const f = failure(e); paint(false, box, state(f.kind, () => show(v), detailOf(f))); }
    }
    return;
  }
  paint(back, state("loading"));
  try {
    const found = await data.lookup(v.term);
    if (n !== seq) return;
    paint(back, found.kind === "reading" ? readingView(found.reading) : noneView(v.term, n));
  } catch (e) {
    if (n === seq) { const f = failure(e); paint(back, h("div", { class: "titlerow" }, h("h1", { translate: "no" }, v.term)), state(f.kind, () => show(v), detailOf(f))); }
  }
}

function follow(p: Place): void {
  if (p.kind === "search") {
    if (view.screen === "term" && !view.typed && view.term === p.term) return;
    void show({ screen: "term", term: p.term, typed: false });
  } else if (p.kind === "search-unreadable") void show({ screen: "unreadable", typed: p.typed });
  else if (view.screen !== "today") void show({ screen: "today" });
}

async function start(): Promise<void> {
  void cache.prune();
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
  chrome.tabs.onUpdated.addListener((_id, change, tab) => { if (change.url && tab.active && tab.windowId === win.id) follow(placeOf(change.url)); });
  // back online: a screen that failed for want of a network tries again
  addEventListener("online", () => { if (root.querySelector(".state.offline")) void show(view); });
}

void start();
