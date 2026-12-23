/**
 * The one address the extension talks to: the public Nichedawn site. Every request goes here and
 * nowhere else (manifest.json also names the Chrome Web Store, for the address of its tabs only), with the person's token when they connected one.
 * `bun run ext:build` writes this origin into the manifest; NICHEDAWN_SITE=<origin> builds a copy
 * against another site (a local `wrangler dev`), for testing only.
 */
const HOSTED = "https://nichedawn.com";
/** True inside the installed extension; false where the panel's page is shown by the site itself (its landing page embeds it). */
export const INSTALLED = typeof chrome !== "undefined" && !!chrome.runtime?.id;
/** The installed extension talks to the public site; the page the site shows talks to the site it is on. */
export const SITE = INSTALLED ? HOSTED : (globalThis.location?.origin ?? HOSTED);
export { HOSTED };

/** The instant check is limited by the site to 10 a minute per visitor (src/limit.ts); the panel keeps under it. */
export const CHECKS_PER_MINUTE = 10;

/** Rivals shown under a reading. */
export const MAX_RIVALS = 5;

/** When the badge is refreshed: 23:30 UTC (08:30 JST), half an hour after the daily deploy carries the new scan. */
export const REFRESH_UTC = { hour: 23, minute: 30 };
