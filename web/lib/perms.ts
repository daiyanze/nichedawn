/**
 * What an extension's manifest asks for, in plain words: the permissions people ask about most, and a summary
 * of the sites it can read. A permission not listed here is shown by its name alone. No DOM in this file.
 */

/** `wide`: it can see or change much of what the person does in the browser. */
export const PERMS: Record<string, { text: string; wide?: boolean }> = {
  "<all_urls>": { text: "Read and change every site", wide: true },
  tabs: { text: "See the address and title of every tab", wide: true },
  history: { text: "Read and change browsing history", wide: true },
  cookies: { text: "Read and change cookies", wide: true },
  webRequest: { text: "See network requests", wide: true },
  webRequestBlocking: { text: "Block or change network requests", wide: true },
  debugger: { text: "Attach the debugger to pages", wide: true },
  nativeMessaging: { text: "Talk to a program installed on the computer", wide: true },
  management: { text: "Manage other extensions", wide: true },
  proxy: { text: "Route traffic through a proxy", wide: true },
  privacy: { text: "Change privacy settings", wide: true },
  clipboardRead: { text: "Read the clipboard", wide: true },
  userScripts: { text: "Run user scripts on pages", wide: true },
  webNavigation: { text: "See where each tab goes", wide: true },
  topSites: { text: "Read the most visited sites", wide: true },
  desktopCapture: { text: "Capture the screen", wide: true },
  tabCapture: { text: "Capture a tab's sound and picture", wide: true },
  pageCapture: { text: "Save pages", wide: true },
  downloads: { text: "Manage downloads" },
  bookmarks: { text: "Read and change bookmarks" },
  geolocation: { text: "Use the location" },
  identity: { text: "Sign in with a Google account" },
  scripting: { text: "Run scripts on the pages it may access" },
  activeTab: { text: "Act on the current tab when clicked" },
  declarativeNetRequest: { text: "Block or redirect requests by rules" },
  declarativeNetRequestWithHostAccess: { text: "Block or redirect requests on its sites" },
  storage: { text: "Store its own data" },
  unlimitedStorage: { text: "Store unlimited data" },
  clipboardWrite: { text: "Write to the clipboard" },
  contextMenus: { text: "Add right-click menu items" },
  notifications: { text: "Show notifications" },
  alarms: { text: "Run on a schedule" },
  offscreen: { text: "Use a hidden page" },
  sidePanel: { text: "Open a side panel" },
  idle: { text: "Know when the computer is idle" },
  power: { text: "Keep the computer awake" },
  tts: { text: "Speak text aloud" },
  search: { text: "Search with the default engine" },
  sessions: { text: "Restore recently closed tabs" },
  tabGroups: { text: "Manage tab groups" },
  readingList: { text: "Read and change the reading list" },
  fontSettings: { text: "Change font settings" },
  contentSettings: { text: "Change site settings", wide: true },
  browsingData: { text: "Clear browsing data", wide: true },
  system: { text: "Read system information" },
  "system.cpu": { text: "Read processor information" },
  "system.memory": { text: "Read memory information" },
  "system.display": { text: "Read display information" },
};

/** A pattern that matches every site, or every site of a scheme. */
const ALL = /^(<all_urls>|\*:\/\/\*\/\*|https?:\/\/\*\/\*|\*:\/\/\*\/|https?:\/\/\*\/)$/;

/** The sites a manifest asks for: every site, or the host names it lists (without schemes and paths), fewest words first. */
export function siteAccess(hosts: string[]): { all: boolean; sites: string[] } {
  if (hosts.some((h) => ALL.test(h))) return { all: true, sites: [] };
  const sites = new Set<string>();
  for (const h of hosts) {
    const m = h.match(/^[^:]+:\/\/([^/]+)/);
    if (m) sites.add(m[1]);
  }
  return { all: false, sites: [...sites].sort() };
}

/** The permissions in order: the wide ones first, then the known ones, then the rest, by name within each. */
export function permRows(perms: string[]): { name: string; text: string; wide: boolean }[] {
  const rank = (p: string) => (PERMS[p]?.wide ? 0 : PERMS[p] ? 1 : 2);
  return [...perms].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).map((name) => ({ name, text: PERMS[name]?.text ?? "", wide: !!PERMS[name]?.wide }));
}

/** What one change says: a new version, or the permissions or sites added and removed. */
export function changeText(kind: string, before: string, after: string): string {
  if (kind === "version") return `Version ${before} to ${after}`;
  if (kind === "publisher") return `Publisher name ${before} to ${after}`;
  const parse = (s: string) => {
    try {
      const a = JSON.parse(s);
      return Array.isArray(a) ? (a as string[]) : [];
    } catch {
      return [];
    }
  };
  const b = new Set(parse(before)), a = new Set(parse(after));
  const added = [...a].filter((x) => !b.has(x)), removed = [...b].filter((x) => !a.has(x));
  const what = kind === "perms" ? "permissions" : "sites";
  return [added.length && `Added ${what}: ${added.join(", ")}`, removed.length && `Removed ${what}: ${removed.join(", ")}`].filter(Boolean).join(". ") || `Same ${what}, in another order`;
}
