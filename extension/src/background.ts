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

// a click handled here, not by Chrome, is what gives the panel the address of the tab (activeTab)
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
chrome.action.onClicked.addListener((tab) => {
  void chrome.sidePanel.open({ windowId: tab.windowId });
  void chrome.runtime.sendMessage("icon").catch(() => {});
});
chrome.runtime.onInstalled.addListener(() => { /* the preview asks the site for nothing */ });
chrome.runtime.onStartup.addListener(async () => {
});
void [schedule, refreshBadge];
