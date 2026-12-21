/** What the scan's own pages (/stats, /day/<day>) share. */
import type { DayMeta } from "../../src/types";

export type Days = Record<string, DayMeta>;

/** A row of big numbers, each with what it counts. `tone` colours one ("go", "watch"). */
export const Tiles = ({ items }: { items: [tone: string, value: string | number, label: string][] }) => (
  <div class="tiles">{items.map(([tone, v, l]) => <div class={`tile ${tone}`}><div class="v">{v}</div><div class="l">{l}</div></div>)}</div>
);
