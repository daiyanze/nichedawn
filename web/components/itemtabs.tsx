/** The tabs over everything about extensions: the lists of /items, and /sites, the extensions by the website they are made for. */
import type { BoardKind } from "../../src/boards";
import { stopped } from "../lib/stopped";

export type ItemTab = "all" | BoardKind;
export const TABS: [ItemTab, string][] = [["all", "All"], ["new", "New listings"], ["gone", "Left the store"], ["rising", "Rising"]];

export const Pill = ({ to, label, on }: { to: string; label: string; on: boolean }) => (
  <a class={{ btn: true, pill: true, on }} href={to} aria-current={on ? "true" : undefined}>{label}</a>
);
/** Only the ones that run. `href`: where a list is, when it keeps more than its own address. */
export const ItemTabs = ({ on, href = (k) => (k === "all" ? "/items" : `/items?b=${k}`) }: { on: ItemTab | "sites"; href?: (k: ItemTab) => string }) => (
  <span class="fgroup">
    {!stopped("lists") && TABS.map(([k, n]) => <Pill to={href(k)} label={n} on={k === on} />)}
    {!stopped("sites") && <Pill to="/sites" label="By website" on={on === "sites"} />}
  </span>
);
