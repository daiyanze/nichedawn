/** What the side panel can say something about, from a tab's address: an extension's store page or its reviews, or nothing. Only the address is read, never the page. */
import { idIn } from "../../src/storeid";

export type Place = { kind: "item"; id: string } | { kind: "other" };

export function placeOf(address: string | undefined | null): Place {
  let u: URL;
  try {
    u = new URL(address ?? "");
  } catch {
    return { kind: "other" };
  }
  const id = u.protocol === "https:" ? idIn(u.origin + u.pathname) : null;
  return id ? { kind: "item", id } : { kind: "other" };
}
