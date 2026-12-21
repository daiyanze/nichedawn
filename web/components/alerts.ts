/** The chips of alerts and openings, and the openings block of a day page. */
import type { Alert } from "../../src/alerts";
import type { DayData, Gap } from "../../src/types";
import { chip, icon, VERDICT_LABEL } from "./ui";
import { esc, fmt, q } from "../lib/site";

export const GAP_LABEL: Record<Gap["kind"], [string, string]> = { delisted: ["s-new", "Delisted"], stale: ["s-heating", "Stale leader"], low_rating: ["s-crowded", "Low-rated leader"] };

/** Openings of one day: terms whose biggest extension left the store or stopped being updated. */
export function gapsBlock(d: DayData): string {
  const gaps = d.gaps ?? [];
  if (!gaps.length) return "";
  const rows = gaps.map((g) => `<tr><td>${chip(...GAP_LABEL[g.kind])}</td><td>${g.term ? `<a class="t" href="/term?t=${q(g.term)}">${esc(g.term)}</a>` : "<span class='meta'>no checked term</span>"}</td>
<td>${icon(g.id)}<a href="/item?id=${g.id}">${esc(g.name)}</a></td><td class="n">${fmt(g.users)}</td><td>${g.kind === "stale" ? `no update for ${fmt(g.days)} days` : g.kind === "low_rating" ? `rated ${g.rating} from ${fmt(g.ratings)} ratings` : "left the store since the last snapshot"}</td></tr>`);
  return `<h2>Openings</h2>
<p class="sub" title="The biggest extension of a term left the store, has had no update for a year, or is rated under 3.5. Only extensions the scan has read can show up here."><a href="/data/runs/${d.day}/gaps.json">gaps.json</a></p>
<div class="card scroll"><table><thead><tr><th>signal</th><th>term</th><th>extension</th><th class="n">users</th><th>what happened</th></tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}

export const ALERT_CHIP: Record<Alert["kind"], [string, string]> = { GO: ["v-go", VERDICT_LABEL.GO], WATCH: ["v-watch", VERDICT_LABEL.WATCH], ...GAP_LABEL };
