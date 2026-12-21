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
/** Platforms shown on the landing page. */
export const LANDING_PLATFORMS = 4;
const PROOF = /<!--proof-->[\s\S]*?<!--\/proof-->/g;

/** One extension that took off: its name, users, age and how many extensions its publisher has. */
const row = (x: Today["rising"][number]) =>
  `<tr><td><a class="nm" href="/item?id=${esc(x.id)}"><img class="ico" src="/icon/${esc(x.id)}?s=64" width="18" height="18" alt="" loading="lazy"><span translate="no">${esc(x.name)}</span></a></td>` +
  `<td class="n">${num(x.users)}</td><td class="n">${x.age === null ? "" : `${num(x.age)} ${x.age === 1 ? "day" : "days"} ago`}</td>` +
  `<td class="meta hide-s">${x.pubN > 1 ? `${num(x.pubN)} extensions` : "first extension"}</td></tr>`;

/** One scan as days.json has it. */
export interface ScanMeta { ids?: number; new?: number; gone?: number; checked?: number; go?: number; watch?: number; skip?: number; top?: string }
/** Scans drawn as columns in the hero. */
export const LANDING_SCANS = 10;

/** t is /data/today.json; scans is days.json: every scan by its day. */
export function landingHtml(tpl: string, t: Today | null, scans: Record<string, ScanMeta> = {}): string {
  if (!t || !t.rising.length || !t.n90) return tpl.replace(PROOF, "");
  const days = Object.keys(scans).sort().slice(-LANDING_SCANS), scan = scans[days[days.length - 1]] ?? {};
  // new extensions per scan, a column each, as tall as its share of the busiest scan; the latest one is marked
  const most = Math.max(...days.map((d) => scans[d].new ?? 0), 1);
  const bars = days.map((d, i) => `<li${i === days.length - 1 ? ' class="on"' : ""} style="--h:${Math.round(((scans[d].new ?? 0) / most) * 100)}%;--i:${i}"><b>${num(scans[d].new ?? 0)}</b><i></i><span>${esc(d.slice(5))}</span></li>`).join("\n");
  const first = t.rising[0];
  const lead = `<img class="ico" src="/icon/${esc(first.id)}?s=64" width="28" height="28" alt=""><span><strong translate="no">${esc(first.name)}</strong><span class="meta lpof"><b>${num(first.users)}</b><span>users</span>${first.age === null ? "" : `<span>${num(first.age)} ${first.age === 1 ? "day" : "days"} after launch</span>`}</span></span>`;
  // the platforms where most launches made it, each with a bar as long as its rate beside the best one
  const plats = t.platforms.filter((p) => p.n90).sort((a, b) => b.hit / b.n90 - a.hit / a.n90).slice(0, LANDING_PLATFORMS), best = Math.max(...plats.map((p) => p.hit / p.n90), 0) || 1;
  const bar = (p: Today["platforms"][number]) =>
    `<li><span translate="no">${esc(p.label)}</span><i style="--w:${Math.round((p.hit / p.n90 / best) * 100)}%"></i><b>${num(p.hit)} of ${num(p.n90)}</b></li>`;
  const fill: Record<string, string> = {
    n90: num(t.n90), hit: num(t.hit), hitUsers: num(TODAY.hitUsers), days: String(TODAY.launchDays), day: esc(t.day),
    rising: num(t.rising.length), ids: num(scan.ids ?? 0), new: num(scan.new ?? 0), gone: num(scan.gone ?? 0),
    bars, lead, top: esc(scan.top ?? ""), checked: num(scan.checked ?? 0),
    go: num(scan.go ?? 0), watch: num(scan.watch ?? 0), skip: num(scan.skip ?? 0), open: num(t.open.length), platforms: plats.map(bar).join("\n"), rows: t.rising.slice(0, LANDING_ROWS).map(row).join("\n"),
  };
  return tpl.replace(/<!--\/?proof-->/g, "").replace(/\{\{(\w+)\}\}/g, (all, k: string) => fill[k] ?? all);
}
