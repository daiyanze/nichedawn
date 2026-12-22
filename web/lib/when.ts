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
