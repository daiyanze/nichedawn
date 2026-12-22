/** A moment said shortly, and a browser's name for itself in plain words. No DOM. */

/** "3 minutes ago", "5 hours ago", then the day. */
export function ago(at: number, now = Date.now()): string {
  const min = Math.floor((now - at) / 60_000), h = Math.floor(min / 60), n = (v: number, one: string) => `${v} ${one}${v === 1 ? "" : "s"} ago`;
  if (min < 1) return "just now";
  if (min < 60) return n(min, "minute");
  if (h < 24) return n(h, "hour");
  return `on ${new Date(at).toISOString().slice(0, 10)}`;
}

/** "Chrome on Mac" from a User-Agent header. */
export function device(agent: string): string {
  const app = /Edg/.test(agent) ? "Edge" : /OPR/.test(agent) ? "Opera" : /Firefox|FxiOS/.test(agent) ? "Firefox" : /Chrome|CriOS/.test(agent) ? "Chrome" : /Safari/.test(agent) ? "Safari" : "";
  const on = /iPhone/.test(agent) ? "iPhone" : /iPad/.test(agent) ? "iPad" : /Android/.test(agent) ? "Android" : /Macintosh/.test(agent) ? "Mac" : /Windows/.test(agent) ? "Windows" : /CrOS/.test(agent) ? "Chromebook" : /Linux/.test(agent) ? "Linux" : "";
  return app && on ? `${app} on ${on}` : app || on || "A browser";
}

/** The scan's clock is Tokyo's, and the admin pages keep to it: "15:06", with the day in front of it when that is not today. */
export function clock(at: number, now = Date.now()): string {
  const t = (ms: number) => new Date(ms + 9 * 3600_000).toISOString(), s = t(at);
  return s.slice(0, 10) === t(now).slice(0, 10) ? s.slice(11, 16) : `${s.slice(5, 10)} ${s.slice(11, 16)}`;
}

/** The time a bar of a chart stands for: when it began, and when it ended if that is more than an hour. */
export const spell = (at: number, step: number, now: number): string => (step <= 3600_000 ? clock(at, now) : `${clock(at, now)} – ${clock(Math.min(at + step, now), now)}`);

/** How long something took: "Under 1 s", "38 s", "23 min 43 s", "2 h 5 min". */
export function took(ms: number): string {
  const s = Math.round(ms / 1000), m = Math.floor(s / 60), h = Math.floor(m / 60);
  return ms < 1000 ? "Under 1 s" : m < 1 ? `${s} s` : h < 1 ? (s % 60 ? `${m} min ${s % 60} s` : `${m} min`) : m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}
