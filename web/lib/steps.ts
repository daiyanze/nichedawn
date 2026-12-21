/** The install steps of each browser (install.ts shows them). Kept apart from the page so they can be checked on their own. */
export type Browser = "edge" | "chrome" | "ios" | "safari" | "other";

/** Which install steps fit, from the browser's own description of itself. */
export function browserOf(ua: string, touchPoints = 0): Browser {
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return "ios";
  if (/Edg\//.test(ua)) return "edge";
  if (/Firefox\//.test(ua)) return "other";
  if (/Chrome\/|Chromium\//.test(ua)) return "chrome";
  if (/Safari\//.test(ua) && /Macintosh/.test(ua)) return "safari";
  return "other";
}

/** What to do by hand, one line per step. No steps: this browser cannot install a site. */
export const STEPS: Record<Browser, string[]> = {
  chrome: ["Open the browser menu at the top right", "Choose Cast, save and share", "Choose Install page as app"],
  edge: ["Open the browser menu at the top right", "Choose Apps", "Choose Install this site as an app"],
  safari: ["Open the File menu", "Choose Add to Dock"],
  ios: ["Tap the Share button", "Choose Add to Home Screen"],
  other: [],
};
