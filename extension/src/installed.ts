/**
 * The check of the person's own extensions: which are no longer in the store, and which have had no update for years.
 * It is asked for with a click each time. Chrome's `management` permission is optional (manifest.json) and given back as
 * soon as the list is read; the list is compared here, with a file that covers the whole store (src/listed.ts), and is
 * neither sent nor kept.
 */
import type { Listed } from "../../src/listed";

/** No update for this many years is worth a line. Over one year would name about two in five extensions with 10,000+ users. */
export const OLD_YEARS = 2;

/** Chrome puts these in by itself, and the store's list leaves them out although their pages are there. */
const WITH_CHROME = new Set(["ghbmnnjooekpmoecnnnilnnbdlolhkhi"]); // Google Docs Offline

export type Installed = Pick<chrome.management.ExtensionInfo, "id" | "name" | "enabled" | "type" | "updateUrl" | "installType">;
export interface Found { id: string; name: string; enabled: boolean; updated: string }
export interface Report {
  /** the day of the store list compared with */
  day: string;
  /** not in the store's list: taken down, not public, or newer than the list */
  missing: Found[];
  /** in the store, no update for OLD_YEARS, the longest first */
  old: Found[];
  /** compared, with nothing to say */
  fine: number;
  /** from somewhere else (loaded from a folder, another store): not compared */
  elsewhere: number;
}

const fromStore = (x: Installed) => x.installType !== "development" && /^https:\/\/clients2\.google\.com\/service\/update2\/crx/.test(x.updateUrl ?? "");

export function compare(mine: Installed[], store: Listed, self: string): Report {
  const [y, rest] = [Number(store.day.slice(0, 4)), store.day.slice(4)];
  const limit = `${y - OLD_YEARS}${rest}`;
  const r: Report = { day: store.day, missing: [], old: [], fine: 0, elsewhere: 0 };
  for (const x of mine) {
    if (x.type !== "extension" || x.id === self) continue;
    if (!fromStore(x)) { r.elsewhere++; continue; }
    const updated = store.find(x.id), found = { id: x.id, name: x.name, enabled: x.enabled, updated: updated ?? "" };
    if (updated === null && !WITH_CHROME.has(x.id)) r.missing.push(found);
    else if (updated && updated <= limit) r.old.push(found);
    else r.fine++;
  }
  r.missing.sort((a, b) => a.name.localeCompare(b.name));
  r.old.sort((a, b) => a.updated.localeCompare(b.updated));
  return r;
}

/**
 * The installed extensions, or null when the person said no. Call it straight from a click: Chrome only asks then.
 * The permission goes back at once, so between two checks the panel cannot read the list.
 */
export async function readInstalled(): Promise<Installed[] | null> {
  const want = { permissions: ["management" as const] };
  if (!(await chrome.permissions.request(want))) return null;
  try {
    return await chrome.management.getAll();
  } finally {
    await chrome.permissions.remove(want).catch(() => {});
  }
}
