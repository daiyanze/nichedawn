/**
 * The service worker: opens the side panel from the toolbar icon, and once a day puts the number of
 * today's new terms on the icon's badge. It asks the site for that number and nothing else.
 */
import * as api from "./api";
import { nextRefresh } from "./cache";
import { REFRESH_UTC } from "./config";
import { TokenStore } from "./token";

const ALARM = "badge";
const mine = new TokenStore(chrome.storage.local);
api.useToken(() => mine.get());

async function refreshBadge(): Promise<void> {
  try {
    api.forget();
    const { day, n } = await api.freshCount();
    await chrome.action.setBadgeBackgroundColor({ color: "#c2410c" });
    await chrome.action.setBadgeTextColor?.({ color: "#ffffff" });
    await chrome.action.setBadgeText({ text: n > 0 ? String(n) : "" });
    await chrome.action.setTitle({ title: day ? `Nichedawn: ${n} new ${n === 1 ? "term" : "terms"} (${day})` : "Nichedawn" });
  } catch {
    // offline, the site is down or no account is connected: keep yesterday's badge, the next alarm tries again
  }
}

function schedule(): void {
  chrome.alarms.create(ALARM, { when: nextRefresh(Date.now(), REFRESH_UTC), periodInMinutes: 24 * 60 });
}

// The icon slides the panel in over the page. The click itself gives access to this one tab (activeTab), so installing
// asks for no website; Chrome's own pages and its store take no script, and there the icon opens the side panel.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});

/** Runs in the page: slides the panel in, or out when it is there. `how`: a click toggles, a new page of the site keeps it. */
function slide(src: string, how: "toggle" | "keep" | "shut"): boolean {
  const ID = "nichedawn-panel", there = document.getElementById(ID), still = matchMedia("(prefers-reduced-motion:reduce)").matches;
  const move = (el: Element, out: boolean) => el.animate([{ transform: "translateX(calc(100% + 16px))" }, { transform: "none" }], { duration: still ? 0 : out ? 160 : 260, easing: "cubic-bezier(.22,1,.36,1)", direction: out ? "reverse" : "normal", fill: "both" });
  if (there) {
    if (how === "keep") return true;
    void move(there, true).finished.then(() => there.remove());
    return false;
  }
  if (how === "shut") return false;
  const host = document.createElement("div");
  host.id = ID;
  host.style.cssText = "all:initial;position:fixed;top:8px;right:8px;bottom:8px;width:min(384px,calc(100vw - 16px));z-index:2147483647;border-radius:12px;box-shadow:0 0 0 1px rgb(0 0 0/.1),0 12px 40px rgb(0 0 0/.22);overflow:hidden";
  const frame = document.createElement("iframe");
  frame.src = src;
  frame.title = "Nichedawn";
  frame.style.cssText = "display:block;width:100%;height:100%;border:0";
  host.attachShadow({ mode: "closed" }).append(frame);
  document.documentElement.append(host);
  if (how === "toggle") { move(host, false); frame.addEventListener("load", () => frame.focus(), { once: true }); }
  return true;
}
const OPEN = "open";
const openTabs = async () => ((await chrome.storage.session.get(OPEN))[OPEN] ?? {}) as Record<string, string>;
async function run(tabId: number, url: string, how: "toggle" | "keep" | "shut"): Promise<void> {
  const host = new URL(url).hostname, src = chrome.runtime.getURL(`sidepanel.html?site=${encodeURIComponent(host.replace(/^www\./, ""))}`);
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: slide, args: [src, how] });
  const open = await openTabs();
  if (r?.result) open[tabId] = host; else delete open[tabId];
  await chrome.storage.session.set({ [OPEN]: open });
}
chrome.action.onClicked.addListener((tab) => {
  const web = tab.id && tab.url && /^https?:/.test(tab.url) && !/^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)/.test(tab.url);
  if (!web) return void chrome.sidePanel.open({ windowId: tab.windowId });
  run(tab.id!, tab.url!, "toggle").catch(() => chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {}));
});
chrome.runtime.onMessage.addListener((m, from) => { if (m === "shut" && from.tab?.id && from.tab.url) void run(from.tab.id, from.tab.url, "shut").catch(() => {}); });
// the next page of the same website keeps the panel; on another website Chrome has taken the access back, and it stays shut
chrome.tabs.onUpdated.addListener(async (id, change, tab) => {
  if (change.status !== "complete") return;
  const was = (await openTabs())[id];
  if (was && tab.url && new URL(tab.url).hostname === was) await run(id, tab.url, "keep").catch(() => {});
});
chrome.runtime.onInstalled.addListener(() => { /* the preview asks the site for nothing */ });
chrome.runtime.onStartup.addListener(async () => {
});
void [schedule, refreshBadge];
