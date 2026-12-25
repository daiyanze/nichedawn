/**
 * The side panel, for the places where nothing can slide in over the page (slide.ts): the Chrome Web Store and Chrome's own pages. It follows
 * the active tab of its window: beside an extension's store page it shows what the scans know about that extension, anywhere else a box
 * to look up a website. It reads the tab's address only, and Chrome gives it the address of store pages alone
 * (manifest.json host_permissions), never the page.
 *
 * Opened as a page with ?url=<address> (sidepanel.html?url=...), it shows what the panel would show for that address and does not follow
 * tabs: for screenshots.
 */
import * as api from "./api";
import { ApiError } from "./api";
import { DayCache } from "./cache";
import { itemUrl, LAST_SITE, SITE } from "./config";
import { item } from "./data";
import { compare, readInstalled, type Found, type Installed, type Report } from "./installed";
import { ago, compact, days, mineRest, num, WORDS } from "./i18n";
import { area, L } from "./page";
import { tokenIn, TokenStore } from "./token";
import { placeOf, type Place } from "./url";
import { listChange, type ItemChange } from "../../src/change";
import { GAP } from "../../src/config";
import type { Beside, Peer } from "../../src/beside";
import { STEPS } from "../../src/steps";
import { ic, type IconName } from "../../web/components/icons";
import { usersChart } from "../../web/components/itemchart";

const W = WORDS[L], cache = new DayCache(area), mine = new TokenStore(area);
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

/** What the panel shows, and why. */
type View = { screen: "home" } | { screen: "installed" } | { screen: "item"; id: string };
let view: View | null = null;
/** bumped on every new view, so an answer for an old one is dropped */
let seq = 0;

function header(back: boolean): HTMLElement {
  return h("header", {},
    h("span", { class: "brand" }, svg(MARK), W.brand),
    back ? h("button", { class: "back", type: "button", click: () => show({ screen: "home" }) }, icon("left"), W.back) : h("button", { class: "back way", type: "button", click: () => show({ screen: "installed" }) }, W.mine));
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

/** At the foot, once a token is kept: a way to take it out again. */
function connectedLine(): HTMLElement {
  const line = h("p", { class: "facts sub linked", hidden: true }, h("span", {}, W.connected),
    h("button", { class: "link", type: "button", click: async () => { await mine.drop(); await area.remove(Object.keys(await area.get(null)).filter((k) => k.startsWith("c:"))); api.forget(); line.hidden = true; } }, W.disconnect));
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

/** Width the trend is drawn at: the panel's content width, so its 11px labels stay 11px. */
const CHART_W = 388;

/** The words of a change: what went is struck through, what came stands after it. */
function changeLine(c: ItemChange): HTMLElement {
  const list = c.kind === "perms" || c.kind === "hosts" ? listChange(c.before, c.after) : null;
  const some = (tag: string, words: string[]) => words.slice(0, 4).map((w) => h(tag, {}, w)).concat(words.length > 4 ? [h("span", {}, `+${words.length - 4}`)] : []);
  return h("li", {}, h("span", { class: "k" }, W.kinds[c.kind] ?? c.kind), h("span", { class: "w", translate: "no" }, ...(list ? [...some("del", list.removed), ...some("ins", list.added)] : [h("del", {}, c.before), h("ins", {}, c.after)])), h("time", { class: "sub num" }, c.day.slice(5)));
}

const since = (day: string) => Math.max(0, Math.floor((Date.now() - Date.parse(day)) / 864e5));
/** What makes an extension replaceable, as on the panel over a page: a year without an update, or a low rating from enough people. */
const weak = (x: { updated: string | null; rating: number | null; ratings: number | null }): string => {
  const r = x.rating === null ? null : Math.round(x.rating * 10) / 10;
  return [x.updated && since(x.updated) >= GAP.staleDays && W.stale(ago(since(x.updated), L)), r !== null && r < GAP.lowRating && (x.ratings ?? 0) >= GAP.minRatings && W.low(r.toFixed(1))].filter(Boolean).join(W.comma);
};

/**
 * Its category from the fewest users to the most, a bar for each step, and the sun where this extension stands: what is right of it is ahead.
 * Pointing at a bar says what it counts in the line above.
 */
function horizon(p: Beside): HTMLElement | null {
  const r = p.rank;
  if (!r) return null;
  const [place, n] = r.cat && r.catOf ? [r.cat, r.catOf] : [r.store, r.storeOf], f = p.field;
  const says = h("p", { class: "facts sub" }), rest = () => says.replaceChildren(h("span", {}, r.cat ? W.ofCat(num(n, L)) : W.ofStore(num(n, L))), ...(f?.tied ? [h("span", {}, W.tied(num(f.tied, L)))] : []));
  rest();
  const top = h("div", { class: "place" }, h("h2", {}, W.place(num(place, L))), says);
  if (!f) return h("section", {}, top);
  const most = Math.max(...f.n), range = (i: number) => (STEPS[i + 1] ? W.between(compact(STEPS[i]!, L), compact(STEPS[i + 1]!, L)) : W.from(compact(STEPS[i]!, L)));
  // a step with nobody on it is a gap; one with a few still shows
  const bars = f.n.map((c, i) => h("i", { class: i === f.at ? "here" : "", "data-i": String(i) }, c ? h("b", { style: `height:${Math.max(2, Math.round((c / most) * 64))}px` }) : null));
  const chart = h("div", { class: "horizon", role: "img", "aria-label": W.horizon(num(place, L), num(n, L)) }, ...bars);
  chart.addEventListener("pointerover", (e) => {
    const i = Number((e.target as Element).closest<HTMLElement>("i")?.dataset.i ?? NaN);
    if (!Number.isNaN(i)) says.replaceChildren(h("span", {}, range(i)), h("span", {}, W.count(num(f.n[i]!, L))));
  });
  chart.addEventListener("pointerleave", rest);
  return h("section", {}, top, chart, h("div", { class: "scale sub", "aria-hidden": "true" }, ...f.n.map((_, i) => h("i", {}, [10, 1e3, 1e5, 1e7].includes(STEPS[i]!) ? (STEPS[i] === 10 ? W.usersN("10") : compact(STEPS[i]!, L)) : null))));
}

/** Extensions with their users, each leading to its store page, where the panel goes on to it. `self` is the one being looked at, put where it belongs among them. */
function peers(list: Peer[], self?: { name: string; users: number }): HTMLElement {
  const rows = list.map((y) => { const w = weak(y); return { users: y.users ?? 0, el: h("li", {},
    out(`https://chromewebstore.google.com/detail/${y.id}`, h("span", { translate: "no", title: y.name }, y.name)), h("span", { class: "n" }, y.users === null ? "–" : compact(y.users, L)), w ? h("span", { class: "sub" }, w) : null) }; });
  if (self) {
    const at = rows.findIndex((r) => r.users < self.users);
    rows.splice(at < 0 ? rows.length : at, 0, { users: self.users, el: h("li", { class: "self", "aria-current": "true" }, h("span", { class: "nm", translate: "no" }, self.name), h("span", { class: "n" }, compact(self.users, L))) });
  }
  return h("ul", { class: "peers" }, ...rows.map((r) => r.el));
}
const part = (title: string, ...body: Kid[]) => h("section", {}, h("h2", {}, title), ...body);
/** A list with its users: the word stands once, above the numbers. */
const counted = (title: string, list: HTMLElement) => h("section", {}, h("div", { class: "hrow" }, h("h2", {}, title), h("span", { class: "sub" }, W.users)), list);

/** The users over time, once there are two readings. The store page has the number itself. */
function moved(p: Beside): HTMLElement | null {
  if (p.history.length < 2) return null;
  const at = p.month ?? p.week, read = h("span", { class: "facts sub" }), box = h("div", { class: "chart flat", role: "img", "aria-label": W.usersTrend });
  box.append(svg(usersChart(p.history, (v) => compact(v, L), CHART_W, 140)));
  box.addEventListener("pointerover", (e) => { const t = e.target as Element; if (t.classList.contains("hit")) read.replaceChildren(h("span", {}, t.getAttribute("data-l") ?? ""), h("span", {}, (t.getAttribute("data-v") ?? "").replace(/ users$/, ""))); });
  box.addEventListener("pointerleave", () => read.replaceChildren());
  return h("section", { class: "trend" }, h("div", { class: "hrow" }, h("h2", {}, W.usersTrend), read,
    at && at.gain !== 0 ? h("span", { class: "num" }, `${at.gain > 0 ? "+" : "−"}${num(Math.abs(at.gain), L)}`, h("span", { class: "sub" }, ` ${p.month ? W.month : W.week}`)) : null), box);
}

/** The websites it can read: one of them is looked up with a click. */
const reads = (a: NonNullable<Beside["access"]>): Kid[] => a.all ? [W.readsAll] : !a.sites.length ? [W.readsNone]
  : [...a.sites.map((s) => h("button", { class: "link", type: "button", translate: "no", title: W.lookUp(s), click: () => { sessionStorage.setItem(LAST_SITE, s); void show({ screen: "home" }); } }, s)), a.n > a.sites.length && h("span", { class: "sub" }, `+${num(a.n - a.sites.length, L)}`)];

/**
 * One extension, beside its store page: only what that page does not say. Where it stands in its category comes first, then who has a similar name,
 * and who else uses its words; the rest is a plain list. Its rating and last update are left to the store page: ours can be two weeks older.
 */
function itemView(p: Beside): HTMLElement {
  const x = p.item, rated = p.ratings.filter((y) => y.rating !== null), first = rated[0], last = rated.at(-1), age = x.created ? since(x.created) : 0, a = p.access;
  const turn = first && last && Math.abs(last.rating! - first.rating!) >= 0.05 ? last.rating! - first.rating! : 0, pace = p.latest && age >= 7 ? p.latest.users / age : 0;
  // its own row among the similar names says which one this is, and so does the store page beside it
  const listed = !!p.similar.length && !!p.latest;
  const row = (label: string, ...value: Kid[]) => [h("dt", {}, label), h("dd", {}, ...value)];
  return h("article", { class: "item" },
    h("div", { class: listed && !p.gone ? "head unseen" : "head" }, h("h1", { translate: "no", title: x.name }, x.name), p.gone ? h("p", { class: "gone" }, `${W.gone} ${p.gone}`) : null),
    horizon(p),
    p.similar.length ? counted(W.similar, peers(p.similar, p.latest ? { name: x.name, users: p.latest.users } : undefined)) : null,
    p.words.length ? part(W.words, h("ul", { class: "words" }, ...p.words.map((k) => h("li", {}, h("span", { translate: "no" }, k.term), h("span", { class: "sub" }, W.shared(num(k.names, L), num(k.recent, L))))))) : null,
    h("dl", { class: "rest" },
      ...(a ? row(W.reads, ...reads(a)) : []),
      ...(a?.perms.length ? row(W.perms, h("span", { translate: "no" }, a.perms.join(", "))) : []),
      ...(x.created ? row(W.created, x.created, h("span", { class: "sub" }, W.ago(age < 31 ? days(age, L) : ago(age, L)))) : []),
      ...(pace ? row(W.pace, W.perDay(pace < 1 ? pace.toFixed(1) : num(pace, L))) : []),
      ...(turn ? row(W.turn, `${turn > 0 ? "+" : "−"}${Math.abs(turn).toFixed(1)}`, h("span", { class: "sub" }, W.sinceDay(first!.day))) : []),
      ...(p.firefox ? row(W.firefox, out(`https://addons.mozilla.org/firefox/addon/${encodeURIComponent(p.firefox.slug)}/`, W.usersN(compact(p.firefox.users, L)))) : [])),
    p.publisher?.others.length ? counted(W.others, peers(p.publisher.others)) : null,
    moved(p),
    p.changes.length ? part(W.changes, h("ul", { class: "changes" }, ...p.changes.map(changeLine))) : null,
    h("div", { class: "end" }, out(itemUrl(x.id), W.fullItem, icon("external")), h("span", { class: "sub" }, `${W.readOn} ${x.read}`)));
}

/** Neither a store page nor a question: the box of the panel over a website (sitepanel.ts), to look one up from here. */
const homeView = () => h("iframe", { src: "sitepanel.html?side", title: W.site, load: markStore });
let inStore = false;
/** In the store the box says that the next extension opened shows here; elsewhere it leads to the store. */
function markStore(): void {
  root.querySelector("iframe")?.contentDocument?.documentElement.classList.toggle("in-store", inStore);
}

function paint(back: boolean, ...body: Kid[]): void {
  root.className = back ? "" : "home";
  root.replaceChildren(header(back), ...body.filter((x): x is Node | string => !!x));
}

async function show(v: View): Promise<void> {
  view = v;
  const n = ++seq;
  const back = v.screen !== "home";
  if (v.screen === "home") return paint(back, homeView(), connectedLine());
  if (v.screen === "installed") return paint(back, mineView());
  paint(back, state("loading"));
  try {
    const p = await item(cache, v.id);
    if (n === seq) paint(back, p ? itemView(p) : h("article", { class: "reading" }, h("div", { class: "head" }, h("h1", {}, W.notRead), h("p", { class: "sub" }, W.notReadSub))));
  } catch (e) {
    const f = failure(e), again = () => void show(v), spent = f.kind === "spent" && !(await mine.get()); // without an account there are a few a day
    if (n === seq) paint(back, spent && h("p", { class: "note", role: "status" }, W.spentFree), spent || f.kind === "login" ? connectView(again) : state(f.kind, again, detailOf(f)));
  }
}

function follow(p: Place): void {
  if (p.kind === "item") {
    if (view?.screen !== "item" || view.id !== p.id) void show({ screen: "item", id: p.id });
  } else {
    inStore = p.store;
    markStore();
    // the report stays while the person goes through Chrome's pages of those extensions
    if (view?.screen !== "home" && view?.screen !== "installed") void show({ screen: "home" });
  }
}

async function start(): Promise<void> {
  void cache.prune();
  const preview = new URLSearchParams(location.search).get("url");
  if (preview !== null) return follow(placeOf(preview));
  const win = await chrome.windows.getCurrent();
  const active = async () => (await chrome.tabs.query({ active: true, windowId: win.id }))[0]?.url;
  follow(placeOf(await active()));
  chrome.tabs.onActivated.addListener(async (i) => { if (i.windowId === win.id) follow(placeOf(await active())); });
  chrome.tabs.onUpdated.addListener((_id, change, tab) => {
    // Chrome tells the address of a store page only; leaving the store shows as a load without one
    if ((change.url || change.status === "loading") && tab.active && tab.windowId === win.id) follow(placeOf(tab.url));
  });
  // back online: a screen that failed for want of a network tries again
  addEventListener("online", () => { if (view && root.querySelector(".state.offline")) void show(view); });
}

void start();
