/** What the scan's own pages (/stats, /day/<day>) share. */
import type { DayMeta } from "../../src/types";

export type Days = Record<string, DayMeta>;

/** The figures of a page, each with what it counts: the first is the one to read. */
export const Tiles = ({ items }: { items: [value: string | number, label: string][] }) => (
  <div class="tiles">{items.map(([v, l]) => <div class="tile"><div class="v">{v}</div><div class="l">{l}</div></div>)}</div>
);
