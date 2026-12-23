/**
 * Keeps an open tab on the newest version of the site, so nobody has to reload by hand. A WebSocket to /api/live
 * (src/updates.ts) says which version is up. When it is not the one this page came with:
 *
 * - the next page opened is loaded whole from the server instead of drawn by the old code (move() here, and the
 *   router's `whole`): it looks like any other move;
 * - a tab nobody has looked at for a minute loads its page again where it was scrolled to, if that loses nothing (quiet()).
 *
 * The page being read is never reloaded.
 */
import { ASK_VERSION } from "../../src/config";
import { pageFeatures } from "../../src/features";
import { withBase } from "../../lean";
import { place, uses } from "./left";
import { me } from "./me";
import { BASE, go } from "./site";
import { leftAt } from "./uses";

/** The version this page came with; none while developing (scripts/dev.ts). */
const MINE = document.querySelector<HTMLMetaElement>('meta[name="build"]')?.content ?? "";
const HIDDEN = 60_000, ASK_EVERY = 4 * 60_000, ANSWER = 10_000, FIRST = 2_000, LAST = 5 * 60_000;
/** sessionStorage: the version a tab in the background was loaded again for, where that page was scrolled to, and the version a missing file was loaded again for. */
const TRIED = "update", AT = "updateAt", MISSED = "updateMissed";

const store = {
  get(k: string) { try { return sessionStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string | null) { try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); return true; } catch { return false; } },
};

let newest = MINE;
/** What is typed and not saved is asked for the way the browser does before a tab closes. */
const unsaved = () => !dispatchEvent(new Event("beforeunload", { cancelable: true }));

/** Whether the next page should come whole from the server: a new version is up, and nothing unsaved would be lost. */
export const whole = () => newest !== MINE && !unsaved();

/** go(), for what is not a link (the palette, the g keys): takes the new version along when there is one. */
export const move = (href: string) => { if (whole()) location.assign(withBase(href, BASE)); else go(href); };

/**
 * A page that only shows data, with nothing typed in it, and that costs the reader none of the day's uses to read again.
 * Not a check: that can read the store again.
 */
function quiet() {
  const p = place.peek(), u = uses.peek();
  if (!pageFeatures(p).length || p === "/check") return false;
  if (me.peek().login === "on" && (!u || leftAt(p, u).length)) return false;
  const typed = [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")].some((i) => i.type !== "checkbox" && i.type !== "radio" && i.value !== i.defaultValue);
  return !typed && !unsaved();
}

/**
 * A page's code could not be downloaded: a deploy a moment ago took the old files away. When a new version is indeed up,
 * loads the page again, once for each version, and says true.
 */
export async function missed(): Promise<boolean> {
  if (!MINE) return false;
  const now = await fetch("/api/live").then((r) => r.json() as Promise<{ build?: string }>).then((b) => b.build).catch(() => undefined);
  if (!now || now === MINE || store.get(MISSED) === now || !store.set(MISSED, now)) return false;
  location.reload();
  return true;
}

let hidden = 0;
function later() {
  clearTimeout(hidden);
  if (!document.hidden || newest === MINE) return;
  hidden = window.setTimeout(() => {
    // once for each version: while a deploy spreads, the server can still hand out the old page
    if (!document.hidden || store.get(TRIED) === newest || !quiet() || !store.set(TRIED, newest)) return;
    store.set(AT, `${document.getElementById("scroll")!.scrollTop} ${location.href}`);
    location.reload();
  }, HIDDEN);
}

/** Where a page loaded again in the background was scrolled to; 0 for any other. */
export function scrolledTo(): number {
  const kept = store.get(AT);
  store.set(AT, null);
  const cut = kept?.indexOf(" ") ?? -1;
  return kept && kept.slice(cut + 1) === location.href ? Number(kept.slice(0, cut)) || 0 : 0;
}

export function startUpdates() {
  if (!MINE) return;
  let ws: WebSocket | null = null, wait = FIRST, again = 0, answer = 0;
  const lost = (was: WebSocket) => {
    if (ws !== was) return;
    ws = null;
    clearTimeout(answer);
    // not everybody at once after a deploy, and ever less often where a network lets no WebSocket through
    again = window.setTimeout(connect, wait * (0.5 + Math.random()));
    wait = Math.min(wait * 2, LAST);
  };
  const connect = () => {
    clearTimeout(again);
    const s = (ws = new WebSocket(`${location.origin.replace(/^http/, "ws")}/api/live`));
    s.onmessage = (e) => {
      clearTimeout(answer);
      wait = FIRST;
      newest = String(e.data) || MINE;
      later();
    };
    s.onclose = () => lost(s);
  };
  /** Is the connection still there? After a sleep it can be dead without a word. */
  const ask = () => {
    if (!ws) return connect();
    if (ws.readyState !== WebSocket.OPEN) return;
    const s = ws;
    s.send(ASK_VERSION);
    clearTimeout(answer);
    answer = window.setTimeout(() => { s.close(); lost(s); }, ANSWER);
  };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) ask(); later(); });
  setInterval(() => { if (ws) ask(); }, ASK_EVERY);
  connect();
}
