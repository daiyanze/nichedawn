/** The build's count of how the extensions with each checked term did (fate.ts). Apart from it, as the pages and the Worker need no part of the scan. */
import { toks } from "./check";
import { fateOf, type Fates, type Tried } from "./fate";
import { matchTerm } from "./pipeline";
import type { Item } from "./types";

/** `known`: every extension ever read; `listed`: is it in the store today. */
export function fates(terms: string[], known: Map<string, Item>, listed: (id: string) => boolean, now: number): Fates {
  const names = [...known.values()].map((x): [string, string] => [x.id, toks(x.name).join(" ")]);
  const tried = (id: string): Tried => { const x = known.get(id)!; return { users: x.users, created: x.created, gone: !listed(id) }; };
  const { old, oldFew, oldSome } = fateOf(names.map(([id]) => tried(id)), now);
  return { store: { old, oldFew, oldSome }, terms: Object.fromEntries(terms.map((t) => [t, fateOf(matchTerm(t, names).ids.map(tried), now)])) };
}
