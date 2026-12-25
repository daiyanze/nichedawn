/**
 * The panel that slides in over a web page when the toolbar icon is pressed (background.ts): how many extensions are made for this
 * website, which of them could be replaced, and what is new. It is a frame of the extension's own, so the page can neither read it nor
 * type into it, and it knows the website only by the ?site= it was opened with. The numbers come from /api/sites/here (src/sitepanel.ts at the root).
 *
 * ?side: inside the side panel (panel.ts), where no website is given: a box to look one up. ?sample: on the site's landing page, a made-up website.
 */
import { complaintsPrompt } from "../../src/complaints";
import { hostIn } from "../../src/sitehost";
import type { Chance, SitePanel } from "../../src/sitepanel";
import type { SiteItem } from "../../src/sites";
import { ic, type IconName } from "../../web/components/icons";
import * as api from "./api";
import { ApiError } from "./api";
import { DayCache } from "./cache";
import { INSTALLED, itemUrl, LAST_SITE, SITE } from "./config";
import { ago, compact, num, SITE_WORDS, WORDS } from "./i18n";
import { area, L } from "./page";
import { TokenStore } from "./token";

const W = SITE_WORDS[L], C = WORDS[L], mine = new TokenStore(area), cache = new DayCache(area);
api.useToken(() => mine.get());

const root = document.getElementById("app")!, asks = new URLSearchParams(location.search), SIDE = asks.has("side"), SAMPLE = !INSTALLED && asks.has("sample");
/** In the side panel the website looked up last stays until the panel is closed. */
const HERE = asks.get("site") ?? (SIDE ? sessionStorage.getItem(LAST_SITE) ?? "" : "");
type Tab = "top" | "chances" | "news";
/** An extension of any of the lists, with what that list knows about it. */
type Row = Pick<SiteItem, "id" | "name" | "users"> & Partial<SiteItem> & Partial<Chance>;
let asked = HERE, seq = 0, icons: Record<string, string> = {};

type Kid = Node | string | number | false | null | undefined;
function h(tag: string, attrs: Record<string, string | ((e: Event) => void)> = {}, ...kids: Kid[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) typeof v === "function" ? el.addEventListener(k, v) : el.setAttribute(k, v);
  el.append(...kids.filter((k): k is Node | string => !!k && typeof k !== "number"));
  return el;
}
const icon = (name: IconName): Node => document.createRange().createContextualFragment(ic(name));
const out = (cls: string, href: string, ...kids: Kid[]) => h("a", { class: cls, href, target: "_blank", rel: "noopener" }, ...kids);
const shut = () => { if (INSTALLED && !SIDE) void chrome.runtime.sendMessage("shut"); };

const backTo = (back?: () => void) => back && h("button", { class: "back", type: "button", click: back }, icon("left"), asked);
// the side panel has its own header around this one
const header = (back?: () => void) => (SIDE ? (back ? h("header", {}, backTo(back)) : "") : h("header", {}, h("span", { class: "brand" }, h("img", { class: "mark", src: INSTALLED ? "icons/32.png" : "/icons/icon-32.png", alt: "" }), C.brand, SAMPLE && h("span", { class: "sample sub" }, C.sample)),
  backTo(back), !SAMPLE && h("button", { class: "x", type: "button", "aria-label": W.close, title: W.close, click: shut }, icon("close"))));

function box(): HTMLElement {
  const input = h("input", { type: "search", "aria-label": W.site, placeholder: W.site, autocomplete: "off", spellcheck: "false", value: asked, translate: "no", ...(SAMPLE ? { readonly: "" } : {}) }) as HTMLInputElement;
  input.addEventListener("focus", () => input.select());
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing || !input.value.trim()) return;
    const site = hostIn(input.value) ?? hostIn(`${input.value.trim()}.com`);
    if (site) look(site); else input.select();
  });
  return h("div", { class: "search" }, icon("globe"), input);
}

const look = (site: string) => { asked = site; if (SIDE) sessionStorage.setItem(LAST_SITE, site); void show(); };

/** The side panel before a website is asked for: some to try, and the other thing that can be looked at here. */
const TRY = ["youtube.com", "github.com", "mail.google.com"];
const empty = () => h("div", { class: "empty" }, h("div", { class: "tries", role: "group", "aria-label": W.tries }, ...TRY.map((s) => h("button", { class: "ghost", type: "button", translate: "no", click: () => look(s) }, s))),
  out("way", "https://chromewebstore.google.com/", icon("extensions"), h("span", {}, W.toStore), icon("external")), h("p", { class: "way here" }, icon("extensions"), W.inStore));

function logo(id: string): HTMLElement {
  if (!icons[id]) return h("span", { class: "logo blank" });
  const img = h("img", { class: "logo", src: `${icons[id]}=s64`, alt: "", decoding: "sync" });
  img.addEventListener("error", () => img.replaceWith(h("span", { class: "logo blank" })));
  return img;
}
/** Why an extension is in its list. Colour never says it alone: each has an icon and words. */
const why = (x: Row, grew = false): HTMLElement | null => {
  const says = [
    x.gone && h("span", { class: "gone" }, icon("close"), W.gone(x.gone.slice(5))),
    x.stale && h("span", { class: "stale" }, icon("refresh"), W.stale(ago(x.stale, L))),
    x.rating && h("span", { class: "low" }, icon("star"), W.low(x.rating.toFixed(1), num(x.ratings ?? 0, L))),
    grew && x.gain && h("span", { class: "up" }, icon("trends"), `+${num(x.gain, L)}`),
  ].filter((k): k is HTMLElement => !!k);
  return says.length ? h("span", { class: "why" }, ...says) : null;
};
const list = (rows: Row[], p: SitePanel, grew = false) => h("ul", { class: "rows" }, ...rows.map((x) => h("li", {}, h("button", { type: "button", click: () => one(x, p) },
  logo(x.id), h("span", { class: "t", translate: "no", title: x.name }, x.name), h("span", { class: "u", title: num(x.users, L) }, compact(x.users)), why(x, grew)))));

/** The three lists, all drawn at once: a tab only shows its own, so nothing is drawn again and no icon loads twice. */
function tabs(p: SitePanel): HTMLElement {
  const n = { top: 0, chances: p.chances.length + p.more, news: new Set([...p.news.fresh, ...p.news.rising].map((x) => x.id)).size };
  const bodies: Record<Tab, HTMLElement> = {
    chances: n.chances ? list(p.chances, p) : h("p", { class: "none" }, W.noChance),
    news: n.news ? h("div", {}, ...([[W.fresh, p.news.fresh], [W.rising, p.news.rising]] as const).flatMap(([t, rows]) => (rows.length ? [h("h2", { class: "cap" }, t), list(rows, p, true)] : []))) : h("p", { class: "none" }, W.noNews),
    top: list(p.top, p),
  };
  const all = (["chances", "news", "top"] as const).map((t) => ({ t, body: h("div", { role: "tabpanel", id: `p-${t}`, "aria-labelledby": `t-${t}` }, bodies[t]),
    button: h("button", { type: "button", role: "tab", id: `t-${t}`, "aria-controls": `p-${t}`, click: () => pick(t) }, W[t], n[t] ? h("small", {}, num(n[t], L)) : null) }));
  const pick = (on: Tab) => { for (const { t, body, button } of all) { body.hidden = t !== on; button.setAttribute("aria-selected", String(t === on)); } };
  pick(n.chances ? "chances" : "top");
  return h("section", { class: "lists" }, h("div", { class: "tabs", role: "tablist" }, ...all.map((x) => x.button)), ...all.map((x) => x.body));
}

function paint(p: SitePanel): void {
  const f = p.facts, { read, store, ready } = p.coverage, part = !ready && store ? h("span", { class: "sub" }, W.read(((read / store) * 100).toFixed(read * 100 < store ? 1 : 0))) : null;
  if (!f) return root.replaceChildren(header(), box(), // until the whole store is read, none is only none yet
    ready ? h("p", { class: "hero" }, h("b", {}, "0"), h("span", {}, W.made(0))) : h("p", {}, W.notYet), p.chances.length ? list(p.chances, p) : "",
    h("div", { class: "foot" }, out("btn", `${SITE}/app/sites`, W.others, icon("external")), part));
  const pc = f.share.map((v) => (f.users ? Math.round((v / f.users) * 100) : 0));
  root.replaceChildren(header(), box(),
    h("p", { class: "hero" }, h("b", {}, num(f.n, L)), h("span", {}, W.made(f.n))),
    h("div", { class: "share" }, h("div", { class: "split", "aria-hidden": "true" }, ...f.share.map((v, i) => (v || !i ? h("i", { class: `p${i}`, style: `flex-grow:${Math.max(v, 1)}` }) : null))),
      h("div", { class: "key" }, h("span", {}, W.users(compact(f.users))), ...W.parts.map((t, i) => (f.share[i] || !i ? h("span", {}, h("i", { class: `p${i}` }), `${t} ${pc[i]}%`) : null)))),
    tabs(p), h("div", { class: "foot" }, out("btn", `${SITE}/app/sites${SAMPLE ? "" : `?s=${encodeURIComponent(f.site)}`}`, W.full, icon("external")), part));
}

/** One extension: what is wrong with it, and the way to its bad reviews. */
function one(x: Row, p: SitePanel): void {
  const store = `https://chromewebstore.google.com/detail/${x.id}`, reviews = `${store}/reviews`;
  const whole = { ...[...p.top, ...p.news.fresh, ...p.news.rising].find((y) => y.id === x.id), ...p.chances.find((y) => y.id === x.id), ...x } as Row;
  const copy = h("button", { class: "ghost", type: "button", click: async () => {
    const ok = await navigator.clipboard.writeText(complaintsPrompt({ name: x.name, urls: [reviews] }, L)).then(() => true, () => false);
    copy.textContent = ok ? C.copied : C.copyFailed;
    setTimeout(() => { copy.textContent = W.copy; }, 1600);
  } }, W.copy);
  const n = (v: string, t: string) => h("div", {}, h("dt", {}, t), h("dd", {}, v));
  const before = [...root.childNodes], at = scrollY;
  root.replaceChildren(header(() => { root.replaceChildren(...before); scrollTo(0, at); }), h("article", { class: "one" },
    h("div", { class: "head" }, logo(x.id), h("div", {}, h("h1", { translate: "no" }, x.name), why(whole))),
    h("dl", { class: "nums" }, n(compact(x.users), W.usersOf), whole.created ? n(whole.created.slice(0, 7), W.created) : n("–", W.created), whole.updated ? n(whole.updated.slice(0, 7), W.updated) : n("–", W.updated)),
    whole.gone || SAMPLE ? null : h("h2", {}, W.complaints),
    whole.gone || SAMPLE ? null : h("ol", { class: "steps" }, h("li", {}, h("span", {}, W.readBad), out("ghost", reviews, W.open, icon("external"))), h("li", {}, h("span", {}, W.sortBad), copy)),
    SAMPLE ? null : h("div", { class: "foot" }, out("btn", itemUrl(x.id), W.fullItem, icon("external")), whole.gone ? null : out("ghost", store, C.storePage, icon("external")))));
  scrollTo(0, 0);
}

/** What the site says about a website. The numbers change once a day, so it is asked once a day. */
async function read(site: string): Promise<SitePanel> {
  if (SAMPLE) return (await fetch("sample.json")).json() as Promise<SitePanel>;
  const had = await cache.get<SitePanel>(`site:${site}`);
  if (had) return had;
  const p = await api.here(site);
  // before the first count there is nothing worth keeping
  if (p.coverage.day) await cache.set(`site:${site}`, p);
  return p;
}

async function show(): Promise<void> {
  const n = ++seq;
  if (!asked) return root.replaceChildren(box(), empty());
  root.replaceChildren(header(), box(), h("div", { class: "skel", role: "status", "aria-label": C.loading }, h("i"), h("i"), h("i")));
  try {
    const p = await read(asked);
    if (n === seq) { icons = p.icons ?? {}; paint(p); }
  } catch (e) {
    if (n !== seq) return;
    const kind = e instanceof ApiError ? e.kind : "error", say = { offline: C.offline, login: W.login, busy: C.busyApi, spent: C.spent, stopped: C.stopped, error: C.error }[kind];
    root.replaceChildren(header(), box(), h("div", { class: "state" }, h("p", {}, say),
      kind === "login" || kind === "spent" ? out("btn", `${SITE}/app/sites?s=${encodeURIComponent(asked)}`, W.full, icon("external")) : kind !== "stopped" && h("button", { class: "btn", type: "button", click: () => void show() }, C.retry)));
  }
}

window.addEventListener("keydown", (e: KeyboardEvent) => { if (e.key === "Escape" && !e.isComposing) shut(); });
if (SIDE) document.documentElement.classList.add("side");
if (!SIDE) void cache.prune(); // the side panel around it does
void show();
