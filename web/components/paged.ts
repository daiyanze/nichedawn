/**
 * A list the Worker gives a page at a time (src/termlist.ts): `ask` is called again when what `query` reads changes, and `answer`
 * then holds the new page. While it is on its way the old one stays on screen (`busy`). Going to another page starts again at
 * the first one as soon as the query is another.
 */
import { batch, computed, effect, onCleanup, signal, type Signal } from "../../lean";
import { pageSize } from "./pager";

export interface Paged<A> {
  answer: Signal<A>;
  busy: Signal<boolean>;
  /** why the last page could not be read, "" when it could */
  failed: Signal<string>;
  /** for the bar under a table (pager.tsx drawBar) */
  turn(page: number): void;
  resize(first: number): void;
}

/** The address of a page of a query. */
export const pageQuery = (query: string, page = 0) => `${query}${query ? "&" : ""}size=${pageSize()}${page ? `&page=${page}` : ""}`;

export function paged<A>(o: { first: A; query: () => string; ask: (query: string) => Promise<A>; /** true while somebody is typing: the request waits for the next letter */ typing?: () => boolean }): Paged<A> {
  const answer = signal(o.first) as Signal<A>, busy = signal(false), failed = signal(""), size = signal(pageSize()), at = signal({ query: "", page: 0 });
  const query = computed(o.query), url = computed(() => { size.value; const q = query.value; return pageQuery(q, at.value.query === q ? at.value.page : 0); });
  let on = url.peek(), n = 0;
  onCleanup(effect(() => {
    const to = url.value, mine = ++n;
    if (to === on) { busy.value = false; return; }
    busy.value = true;
    const read = () => o.ask(to).then((a) => {
      if (mine !== n) return;
      on = to;
      const back = held();
      batch(() => { answer.value = a; failed.value = ""; busy.value = false; });
      back();
    }, (e) => { if (mine === n) batch(() => { failed.value = String((e as Error)?.message ?? e); busy.value = false; }); });
    const t = setTimeout(read, o.typing?.() ? 250 : 0);
    onCleanup(() => { clearTimeout(t); n++; });
  }));
  return {
    answer, busy, failed,
    turn: (page) => { at.value = { query: query.peek(), page }; },
    resize: (first) => batch(() => { size.value = pageSize(); at.value = { query: query.peek(), page: Math.floor(first / pageSize()) }; }),
  };
}

/** The bar under a table is drawn again with the new page: puts the keyboard back on the button it was on, or on one that works. */
function held(): () => void {
  const el = document.activeElement, on = el?.closest(".pager") && el.tagName === "BUTTON" ? el.textContent : null;
  return () => {
    if (on === null || el!.isConnected) return;
    const all = [...document.querySelectorAll<HTMLButtonElement>("#app .pager button")], next = all.find((b) => b.textContent === on);
    (next && !next.disabled ? next : all.find((b) => !b.disabled))?.focus();
  };
}
