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

/** The site's page of an extension. */
export const itemUrl = (id: string) => `${SITE}/app/item?id=${encodeURIComponent(id)}`;

/** The site's list of the extensions with these words in their name. */
export const namesUrl = (term: string) => `${SITE}/app/items?q=${encodeURIComponent(term)}`;
