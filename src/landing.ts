/**
 * The landing page (/): web/landing/index.html with the latest scan's numbers written into it by the build, so
 * the page is plain HTML a search engine reads without running anything. The part between <!--proof--> and
 * <!--/proof--> shows real numbers and extensions from the latest scan; a build with no data leaves those parts out.
 */
import { TODAY, type Today } from "./today";

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const num = (n: number) => n.toLocaleString("en-US");
/** Extensions shown on the landing page. */
export const LANDING_ROWS = 6;
const PROOF = /<!--proof-->[\s\S]*?<!--\/proof-->/g;

/** One extension that took off: its name, users, age and how many extensions its publisher has. */
const row = (x: Today["rising"][number]) =>
  `<tr><td><a class="nm" href="/item?id=${esc(x.id)}"><img class="ico" src="/icon/${esc(x.id)}?s=64" width="18" height="18" alt="" loading="lazy"><span translate="no">${esc(x.name)}</span></a></td>` +
  `<td class="n">${num(x.users)}</td><td class="n">${x.age === null ? "" : `${num(x.age)} ${x.age === 1 ? "day" : "days"} ago`}</td>` +
  `<td class="meta hide-s">${x.pubN > 1 ? `${num(x.pubN)} extensions` : "first extension"}</td></tr>`;

/** t is /data/today.json; scan is the latest day of days.json: extensions read, new and gone on that scan. */
export function landingHtml(tpl: string, t: Today | null, scan: { ids?: number; new?: number; gone?: number } = {}): string {
  if (!t || !t.rising.length || !t.n90) return tpl.replace(PROOF, "");
  const fill: Record<string, string> = {
    n90: num(t.n90), hit: num(t.hit), hitUsers: num(TODAY.hitUsers), days: String(TODAY.launchDays), day: esc(t.day),
    rising: num(t.rising.length), ids: num(scan.ids ?? 0), new: num(scan.new ?? 0), gone: num(scan.gone ?? 0), rows: t.rising.slice(0, LANDING_ROWS).map(row).join("\n"),
  };
  return tpl.replace(/<!--\/?proof-->/g, "").replace(/\{\{(\w+)\}\}/g, (all, k: string) => fill[k] ?? all);
}
