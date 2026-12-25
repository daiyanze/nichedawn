/**
 * The check of the person's own extensions: which are no longer in the store, which have had no update for years, and which can read a website.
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
export const readInstalled = (): Promise<Installed[] | null> => withList((list) => list);

/** Asks for the permission, does the work with it and gives it back; null when the person said no. */
async function withList<T>(work: (list: chrome.management.ExtensionInfo[]) => Promise<T> | T): Promise<T | null> {
  const want = { permissions: ["management" as const] };
  if (!(await chrome.permissions.request(want))) return null;
  try {
    return await work(await chrome.management.getAll());
  } finally {
    await chrome.permissions.remove(want).catch(() => {});
  }
}

export interface Reader { id: string; name: string }
/** Which of the installed extensions can read a website. */
export interface Readers {
  /** this website by name */
  here: Reader[];
  /** every website */
  all: Reader[];
  /** more websites than Chrome names: this one may be among them */
  some: Reader[];
  /** the ones that cannot */
  not: number;
}
/** What Chrome says of access to every website, to more than it names, and to H alone or with all under it, in the browser's language. */
export interface Said { all: string; some: string; one: string; under: string }
const H = "nichedawn-host.example";

/** Host patterns of a manifest: does this one take in the website? */
export function takesIn(pattern: string, host: string): boolean {
  if (pattern === "<all_urls>") return true;
  const h = pattern.match(/^(?:\*|https?):\/\/([^/:]+)/)?.[1];
  return h === "*" || h === host || h === `www.${host}` || (!!h?.startsWith("*.") && (host === h.slice(2) || host.endsWith(h.slice(1))));
}

/**
 * Sorts the extensions that are on by what they can read. Chrome gives the host permissions as patterns, but leaves out the websites of
 * content scripts, the usual way to run on a page. Those are in the permission texts only ("Read and change your data on github.com"), so the
 * texts are compared with what Chrome says of sample manifests, in whatever language it speaks. Both already leave out access the person took back.
 */
export function readersOf(list: { id: string; name: string; hosts: string[]; says: string[] }[], host: string, said: Said): Readers {
  const r: Readers = { here: [], all: [], some: [], not: 0 };
  const parents = host.split(".").slice(0, -1).map((_, i) => host.split(".").slice(i).join("."));
  // "all github.com sites": what is left of the text for *.H without the words around H in the other one
  const [before, after] = said.one.split(H).map((x) => x.trim());
  const under = said.under.slice(before.length, after ? -after.length : undefined).trim();
  const names = (text: string, h: string) => new RegExp(`(?<![\\w.-])${h.replace(/[.]/g, "\\.")}(?![\\w-]|\\.\\w)`).test(text);
  for (const x of list) {
    const to = { id: x.id, name: x.name };
    if (x.hosts.some((p) => /^<all_urls>$|^(\*|https?):\/\/\*\//.test(p)) || x.says.includes(said.all)) r.all.push(to);
    else if (x.hosts.some((p) => takesIn(p, host)) || x.says.some((t) => {
      const wide = parents.filter((p) => t.includes(under.replace(H, p)));
      return wide.length > 0 || [host, `www.${host}`].some((h) => names(parents.reduce((s, p) => s.replace(under.replace(H, p), ""), t), h));
    })) r.here.push(to);
    else if (x.says.includes(said.some)) r.some.push(to);
    else r.not++;
  }
  for (const k of ["here", "all", "some"] as const) r[k].sort((a, b) => a.name.localeCompare(b.name));
  return r;
}

/** Which installed extensions can read `host`, worked out on this computer; null when the person said no. Straight from a click, like readInstalled. */
export const readReaders = (host: string) => withList(async (list): Promise<Readers> => {
  const of = async (...hosts: string[]) => (await chrome.management.getPermissionWarningsByManifest(JSON.stringify({ manifest_version: 3, name: "x", version: "1", host_permissions: hosts })))[0] ?? "";
  const [all, some, one, under] = await Promise.all([of("<all_urls>"), of(...[1, 2, 3, 4, 5].map((i) => `https://n${i}.example/*`)), of(`https://${H}/*`), of(`https://*.${H}/*`)]);
  const on = list.filter((x) => x.type === "extension" && x.enabled && x.id !== chrome.runtime.id);
  return readersOf(await Promise.all(on.map(async (x) => ({ id: x.id, name: x.name, hosts: x.hostPermissions ?? [], says: await chrome.management.getPermissionWarningsById(x.id) }))), host, { all, some, one, under });
});
