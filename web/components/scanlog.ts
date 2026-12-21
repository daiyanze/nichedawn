/** What the scan's own pages (/stats, /day/<day>) share. */
import type { DayMeta } from "../../src/types";
import { esc } from "../lib/site";

export type Days = Record<string, DayMeta>;

export function tiles(items: [string, string | number, string][]) {
  return `<div class="tiles">${items.map(([c, v, l]) => `<div class="tile ${c}"><div class="v">${esc(v)}</div><div class="l">${esc(l)}</div></div>`).join("")}</div>`;
}
