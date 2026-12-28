/** Who is using the site: read once from /api/me as the app starts, and kept in a signal that the rail and the pages follow. */
import { pageFeatures, useAt } from "../../src/features";
import { stoppedPath } from "../../src/switches";
import { APP } from "../../src/config";
import type { DayOver, Feature, Me } from "../../src/me";
import { signal } from "../../lean";

export type { Me };

const OFF: Me = { login: "off", ways: [], user: null };
export const me = signal<Me>(OFF);

/** Asks again who this is (after logging in or out, a new name). A site that does not answer is taken as open: each page then says what it could not read. Asked too often, it is who it was. */
export const readMe = async (): Promise<Me> => {
  me.value = await fetch("/api/me").then((r) => (r.ok ? (r.json() as Promise<Me>) : r.status === 429 ? me.peek() : OFF)).catch(() => OFF);
  return me.value;
};
/** Settles once the first answer is in. */
export const ready = readMe();

/** Closed to this person at the moment. */
export const shut = (f: Feature) => !!me.peek().closed?.includes(f);
/** What stands in the way of a page (its address from the app's root): a login, or that it is closed to everybody for now. Null: nothing. */
export function closedPage(path: string): "login" | "off" | null {
  const { login, user, off } = me.peek(), of = pageFeatures(path);
  if (off && stoppedPath(APP + path, off)) return "off";
  if (login !== "on" || (of.length ? !of.every(shut) : user)) return null;
  return user ? "off" : "login";
}

/** What a page needs once somebody's trial is over: the feature that takes Pro now, when nothing else on the page is left to them. */
export const endedPage = (path: string): Feature | null => {
  const past = me.peek().user?.past, of = pageFeatures(path);
  return past && of.length && of.every((f) => past.ended.includes(f) || shut(f)) ? of.find((f) => past.ended.includes(f)) ?? null : null;
};

/** Set once a day's uses of what the page needs are used up, until the next page: site.ts then shows that in place of the page. */
export const over = signal<DayOver | null>(null);
let onOver = () => {};
export const whenOver = (fn: () => void) => { onOver = fn; };

let onEnd = () => {};
/** What to do when the login ends while the app is open (app.ts draws the page again, which is then the login). */
export const whenEnded = (fn: () => void) => { onEnd = fn; };

let onStopped = () => {};
/** What to do when a feature was stopped while the app is open. */
export const whenStopped = (fn: () => void) => { onStopped = fn; };

let onUse = () => {};
/** What to do once a feature has been used: the count of what is left has moved. */
export const whenUsed = (fn: () => void) => { onUse = fn; };

/** Every answer of the site passes here: a 401 to someone who was logged in means the login is over, and a 429 that says when it resets that the day's uses are. */
export async function seen(r: Response): Promise<Response> {
  if (r.url && useAt(new Request(r.url), new URL(r.url))) onUse();
  if (r.status === 429) {
    const b = (await r.clone().json().catch(() => null)) as DayOver | null;
    if (b?.resets) { over.value = b; onOver(); }
  }
  if (r.status === 403 && ((await r.clone().json().catch(() => null)) as { stopped?: true } | null)?.stopped) {
    const was = String(me.peek().off);
    // only news is worth starting the app again
    void readMe().then((m) => { if (String(m.off) !== was) onStopped(); });
  }
  if (r.status === 401 && me.peek().login === "on" && me.peek().user) {
    me.value = { ...me.peek(), user: null };
    onEnd();
  }
  return r;
}
