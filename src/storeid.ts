/** An extension's id, and where one stands in a store address. No imports, so the extension can use it. */
export const ID = /^[a-p]{32}$/;

/** The id in what was typed: an id itself, or a store address that ends in one. */
export function idIn(q: string): string | null {
  const s = q.trim();
  if (ID.test(s)) return s;
  const m = s.match(/(?:chromewebstore\.google\.com|chrome\.google\.com\/webstore)\/detail\/(?:[^/?#]*\/)?([a-p]{32})(?:[/?#]|$)/);
  return m ? m[1] : null;
}
