/** Who is using the site: read once from /api/me as the app starts, and kept in a signal that the rail and the pages follow. */
import type { Me } from "../../src/me";
import { signal } from "../../lean";

export type { Me };

const OFF: Me = { login: "off", ways: [], user: null };
export const me = signal<Me>(OFF);

/** Asks again who this is (after logging in or out, a new name). A site that does not answer is taken as open: each page then says what it could not read. */
export const readMe = async (): Promise<Me> => {
  me.value = await fetch("/api/me").then((r) => (r.ok ? (r.json() as Promise<Me>) : OFF)).catch(() => OFF);
  return me.value;
};
/** Settles once the first answer is in. */
export const ready = readMe();

/** The data is closed to this visitor until they log in. */
export const needsLogin = () => me.peek().login === "on" && !me.peek().user;

let onEnd = () => {};
/** What to do when the login ends while the app is open (app.ts draws the page again, which is then the login). */
export const whenEnded = (fn: () => void) => { onEnd = fn; };

/** Every answer of the site passes here: a 401 to someone who was logged in means the login is over. */
export function seen(r: Response): Response {
  if (r.status === 401 && me.peek().login === "on" && me.peek().user) {
    me.value = { ...me.peek(), user: null };
    onEnd();
  }
  return r;
}
