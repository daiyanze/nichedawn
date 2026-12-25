/** What the side panel can say something about, from a tab's address: an extension's store page or its reviews, or nothing. `store`: it is another page of the store. Only the address is read, never the page. */
import { idIn } from "../../src/storeid";

export type Place = { kind: "item"; id: string } | { kind: "other"; store: boolean };

const STORE = /^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)(\/|$)/;

export function placeOf(address: string | undefined | null): Place {
  let u: URL;
  try {
    u = new URL(address ?? "");
  } catch {
    return { kind: "other", store: false };
  }
  const id = u.protocol === "https:" ? idIn(u.origin + u.pathname) : null;
  return id ? { kind: "item", id } : { kind: "other", store: STORE.test(u.origin + u.pathname) };
}
