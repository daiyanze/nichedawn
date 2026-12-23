/**
 * What the person who is logged in has left today, kept in one signal for the rail, the line above a page and the
 * account page. Asked again shortly after each use, and when the tab is looked at again.
 */
import type { UsesToday } from "../../src/me";
import { me, whenUsed } from "./me";
import { effect, signal } from "../../lean";

export const uses = signal<UsesToday | null>(null);
/** The first question got no answer. */
export const unread = signal(false);
/** The page on screen, as its address from the app's root. */
export const place = signal("");

export async function readUses(): Promise<UsesToday | null> {
  const who = me.peek().user?.email;
  if (!who) return null;
  const got = await fetch("/api/account/uses").then((r) => (r.ok ? (r.json() as Promise<UsesToday>) : null)).catch(() => null);
  // somebody who logged out meanwhile has nothing left to see
  if (me.peek().user?.email !== who) return null;
  if (got) uses.value = got;
  unread.value = !uses.peek();
  return got;
}

let timer = 0;
const soon = () => { clearTimeout(timer); timer = window.setTimeout(() => void readUses(), 400); };

export function startLeft() {
  effect(() => { if (me.value.user) void readUses(); else uses.value = null; });
  whenUsed(() => { if (me.peek().user) soon(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && me.peek().user) soon(); });
}

/** "09:00" on the reader's own clock. */
export const hour = (at: number) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
