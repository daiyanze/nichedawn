/**
 * The service worker: opens the panel from the toolbar icon, and once a day puts the number of
 * today's new terms on the icon's badge. It asks the site for that number and nothing else.
 */
import * as api from "./api";
import { nextRefresh } from "./cache";
import { REFRESH_UTC } from "./config";
import { siteOfTab, slide, slidesOn } from "./slide";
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

// The icon slides the panel in over the page (slide.ts). The press itself gives access to this one tab (activeTab), so installing asks for no
// website. Where no panel can slide in, it opens the side panel, which on a store search shows the reading of the term.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});

/** The tabs with the panel open, by the host it was opened on; gone with the browser. */
const OPEN = "open";
const openTabs = async () => ((await chrome.storage.session.get(OPEN))[OPEN] ?? {}) as Record<string, string>;
async function run(tabId: number, url: string, how: "toggle" | "keep" | "shut"): Promise<void> {
  const src = chrome.runtime.getURL(`sitepanel.html?site=${encodeURIComponent(siteOfTab(url))}`);
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: slide, args: [src, how] }), open = await openTabs();
  if (r?.result) open[tabId] = new URL(url).hostname;
  else delete open[tabId];
  await chrome.storage.session.set({ [OPEN]: open });
}
chrome.action.onClicked.addListener((tab) => {
  if (!tab.id || !slidesOn(tab.url)) return void chrome.sidePanel.open({ windowId: tab.windowId });
  run(tab.id, tab.url, "toggle").catch(() => chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {}));
});
chrome.runtime.onMessage.addListener((m, from) => { if (m === "shut" && from.tab?.id && from.tab.url) void run(from.tab.id, from.tab.url, "shut").catch(() => {}); });
// the next page of the same website keeps the panel. On another website Chrome has taken the access back, and it stays shut
chrome.tabs.onUpdated.addListener(async (id, change, tab) => {
  if (change.status === "complete" && tab.url && (await openTabs())[id] === new URL(tab.url).hostname) await run(id, tab.url, "keep").catch(() => {});
});

chrome.runtime.onInstalled.addListener(() => { schedule(); void refreshBadge(); });
chrome.runtime.onStartup.addListener(async () => {
  if (!(await chrome.alarms.get(ALARM))) schedule();
  void refreshBadge();
});
chrome.alarms.onAlarm.addListener((a) => { if (a.name === ALARM) void refreshBadge(); });
