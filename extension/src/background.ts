/**
 * The service worker: opens the side panel from the toolbar icon, and once a day puts the number of
 * today's new terms on the icon's badge. It reads two small files of the site and nothing else.
 */
import * as api from "./api";
import { nextRefresh } from "./cache";
import { REFRESH_UTC } from "./config";
import { latestDay, newTerms } from "./model";
import { TokenStore } from "./token";

const ALARM = "badge";
const mine = new TokenStore(chrome.storage.local);
api.useToken(() => mine.get());

async function refreshBadge(): Promise<void> {
  try {
    api.forget();
    const day = latestDay(await api.days());
    const n = day ? newTerms(await api.termIndex(), day).length : 0;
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

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
chrome.runtime.onInstalled.addListener(() => { schedule(); void refreshBadge(); });
chrome.runtime.onStartup.addListener(async () => {
  if (!(await chrome.alarms.get(ALARM))) schedule();
  void refreshBadge();
});
chrome.alarms.onAlarm.addListener((a) => { if (a.name === ALARM) void refreshBadge(); });
