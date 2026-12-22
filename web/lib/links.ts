/** Outside links: which ones leave the site, and the rel they carry (app.ts marks them). */

/** True for a web link that leaves this site. mailto:, data: and the site's own paths are not. */
export const isExternal = (href: string, origin: string) => {
  try { const u = new URL(href, origin); return /^https?:$/.test(u.protocol) && u.origin !== origin; } catch { return false; }
};

/** The rel every outside link carries: it passes no ranking to the site it points at. */
export const EXTERNAL_REL = "nofollow noopener";

/** An extension's page in the store; the store puts the name in the address itself. */
export const storePage = (id: string) => `https://chromewebstore.google.com/detail/x/${id}`;
