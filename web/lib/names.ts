/** Names the store gives as codes, in words. */
import { categoryWords } from "../../src/signals";

/** "make_chrome_yours/privacy" is Privacy. A category with no part in front is a kind of theme: "games" is Games theme. */
export function categoryName(c: string | null | undefined): string {
  if (!c) return "";
  const w = categoryWords(c), name = w[0].toUpperCase() + w.slice(1);
  return c.includes("/") ? name : `${name} theme`;
}

/** A publisher without a name has only a long code: its first eight signs are enough to tell it apart. */
export const publisherName = (name: string | null | undefined, id: string): string => {
  const n = name || id;
  return /^u[0-9a-f]{32}$/.test(n) ? `Publisher ${n.slice(1, 9)}` : n;
};
