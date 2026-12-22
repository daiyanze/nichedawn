/**
 * The person's token for the site, made on their account page and pasted in the panel. It is kept in this browser's
 * chrome.storage.local, goes with every request to the site (api.ts) and nowhere else. Not needed while the site is open.
 */
import type { Area } from "./cache";

const KEY = "token";
/** What a token looks like (src/tokens.ts). */
const SHAPE = /nd_[A-Za-z0-9]{32}/;

/** The token in what was pasted, which may have words or quotes around it; null when there is none. */
export const tokenIn = (pasted: string): string | null => SHAPE.exec(pasted)?.[0] ?? null;

export class TokenStore {
  constructor(private area: Area) {}
  async get(): Promise<string | null> {
    const t = (await this.area.get([KEY]))[KEY];
    return typeof t === "string" ? t : null;
  }
  set(token: string): Promise<void> { return this.area.set({ [KEY]: token }); }
  drop(): Promise<void> { return this.area.remove([KEY]); }
}
