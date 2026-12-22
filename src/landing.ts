/**
 * The landing page (/): web/landing/index.html with the latest scan's numbers and the hero's picture written into it by the build, so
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
/** Extensions that float above the sun in the hero, in the accent. */
export const LANDING_SPARKS = 5;

/** A meerkat standing with its feet at x,y. Each of the three has its own coat, height, head turn and pose. */
interface Kat { body: string; belly: string; mask: string; h: number; head: number; turn: number; tilt: number; pose: "stand" | "lean" | "sit" }
const KATS: [number, number, Kat][] = [
  [46, 1.3, { body: "#ff7a1a", belly: "#ffc089", mask: "#2a1a10", h: 74, head: 1, turn: 1, tilt: -4, pose: "stand" }],
  [108, 1.26, { body: "#c98f58", belly: "#ecc79c", mask: "#3a2414", h: 52, head: 1.02, turn: -0.25, tilt: 11, pose: "lean" }],
  [168, 1.22, { body: "#f1d2a4", belly: "#fff1dc", mask: "#5a3d26", h: 24, head: 1.12, turn: 0.5, tilt: -8, pose: "sit" }],
];
const r1 = (n: number) => Math.round(n * 10) / 10;
function kat(x: number, y: number, k: number, o: Kat): string {
  const { body: B, belly: L, mask: M, h: H, turn: t } = o, sit = o.pose === "sit", w0 = sit ? 19 : 15, w1 = 11;
  const arm = (x1: number, y1: number, x2: number, y2: number) => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${B}" stroke-width="6" stroke-linecap="round"/>`;
  const tail = sit
    ? `<path d="M12 -4q30 4 38 -10" fill="none" stroke="${B}" stroke-width="5" stroke-linecap="round"/><circle cx="50" cy="-14" r="3" fill="${M}"/>`
    : `<path d="M-10 -3q-28 6 -40 -12" fill="none" stroke="${B}" stroke-width="5" stroke-linecap="round"/><circle cx="-50" cy="-15" r="3" fill="${M}"/>`;
  const torso = (a: number, b: number, top: number, foot: number) =>
    `M${r1(-a)} ${foot}C${r1(-a - (a === w0 ? 3 : 0))} ${r1(-H * 0.45)} ${r1(-b)} ${r1(-H * 0.8)} ${r1(-b)} ${top}H${r1(b)}C${r1(b)} ${r1(-H * 0.8)} ${r1(a + (a === w0 ? 3 : 0))} ${r1(-H * 0.45)} ${r1(a)} ${foot}Z`;
  const eye = (cx: number, rot: number) => `<ellipse cx="${r1(cx)}" cy="-2" rx="5.2" ry="4.4" fill="${M}" transform="rotate(${rot} ${r1(cx)} -2)"/>`;
  const pupil = (cx: number) => `<circle cx="${r1(cx)}" cy="-2.5" r="2.3" fill="#0b0b0b"/><circle cx="${r1(cx + 0.7)}" cy="-3.3" r=".9" fill="#fff"/>`;
  const arms = sit ? arm(-w1 + 1, -H + 8, -9, -12) + arm(w1 - 1, -H + 8, 9, -12)
    : o.pose === "lean" ? arm(w1 - 1, -H + 10, w1 + 1, -H + 30) + arm(-w1 + 1, -H + 9, -w1 - 17, -H + 3)
    : arm(-w1 + 1, -H + 10, -w1 + 3, -H + 32) + arm(w1 - 1, -H + 10, w1 - 3, -H + 32);
  return `<g transform="translate(${x} ${y}) scale(${k})">${tail}<ellipse cx="-9" cy="-2" rx="8" ry="4" fill="${B}"/><ellipse cx="9" cy="-2" rx="8" ry="4" fill="${B}"/>` +
    `<path d="${torso(w0, w1, -H, -4)}" fill="${B}"/><path d="${torso(w0 * 0.55, w1 * 0.55, -H + 2, -5)}" fill="${L}"/>` +
    `<g transform="translate(0 ${r1(-H - 9 * o.head)}) rotate(${o.tilt}) scale(${o.head})">` +
    `<ellipse cx="${r1(-16 - t * 2)}" cy="-1" rx="4.5" ry="5" fill="${M}"/><ellipse cx="${r1(16 - t * 2)}" cy="-1" rx="4.5" ry="5" fill="${M}"/>` +
    `<ellipse rx="18" ry="14.5" fill="${B}"/><ellipse cx="${r1(t * 7)}" cy="7" rx="8.5" ry="6.5" fill="${L}"/>` +
    eye(-8 + t * 5, -18) + eye(8 + t * 5, 18) + pupil(-7.5 + t * 6) + pupil(8.5 + t * 6) +
    `<ellipse cx="${r1(t * 9)}" cy="4.5" rx="2.6" ry="1.9" fill="#0b0b0b"/><path d="M${r1(t * 9 - 3)} 8.5q3 2.2 6 0" fill="none" stroke="#0b0b0b" stroke-linecap="round"/></g>` +
    arms + (sit ? `<rect x="-7.5" y="-20.5" width="15" height="15" rx="3.3" fill="#ff7a1a" transform="rotate(8 0 -13)"/>` : "") + `</g>`;
}

/**
 * The hero's picture: a sun rising over the horizon, built of small tiles, an extension each, with the extensions
 * taking off today floating above it in the accent (each a link to its page), and three meerkats watching.
 * The tiles' shades come from a fixed sequence, so the same build draws the same picture.
 */
export function dawnSvg(rising: Today["rising"]): string {
  let seed = 97;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cx = 322, gy = 330, R = 150, step = 16, z = 13, glyphs = ["", `<circle r="2.6"/>`, `<rect x="-2.6" y="-1.1" width="5.2" height="2.2" rx=".8"/>`, `<path d="M-2.6 2.6L0-2.6l2.6 5.2z"/>`];
  let tiles = "";
  for (let y = gy - step / 2 - 2; y > gy - R - 8; y -= step) for (let x = cx - R + 3; x <= cx + R; x += step) {
    const d = Math.hypot(x - cx, y - gy);
    if (d > R) continue;
    const op = r1(Math.min(1, 0.42 + 0.5 * rnd() * (1.6 - d / R))), g = glyphs[Math.floor(rnd() * 4)];
    tiles += `<g transform="translate(${r1(x)} ${r1(y)})"><rect x="${-z / 2}" y="${-z / 2}" width="${z}" height="${z}" rx="2.9" fill="#e9e9e6" opacity="${op}"/>${g ? `<g fill="#0b0b0b" opacity=".5">${g}</g>` : ""}</g>`;
  }
  const spots: [number, number, number][] = [[-66, -18, -12], [8, -34, 8], [80, -10, 20], [-128, 44, -20], [134, 50, 14]];
  const sparks = rising.slice(0, LANDING_SPARKS).map((x, i) => {
    const [dx, dy, rot] = spots[i];
    return `<a href="/item?id=${esc(x.id)}" style="--i:${i}"><title>${esc(x.name)}, ${num(x.users)} users</title><rect x="-7.5" y="-7.5" width="15" height="15" rx="3.3" fill="#ff7a1a" transform="translate(${cx + dx} ${gy - R + dy}) rotate(${rot})"/></a>`;
  }).join("");
  let grass = "";
  for (let i = 0; i < 34; i++) {
    const x = r1(8 + rnd() * 464), h = r1(4 + rnd() * 9), lean = r1((rnd() - 0.5) * 5);
    if (x < 215) continue;
    grass += `<path d="M${x} ${gy}l${lean} ${-h}"/>`;
  }
  return `<svg viewBox="0 120 480 222" role="img" aria-label="A sun built of small tiles rises over the horizon while three meerkats watch">` +
    `<g class="lpsun">${tiles}</g><g class="lpsparks">${sparks}</g><path d="M0 ${gy}H480" stroke="#e9e9e6" stroke-width="1.5"/>` +
    `<g stroke="#e9e9e6" stroke-opacity=".5">${grass}</g>${KATS.map(([x, k, o]) => kat(x, gy, k, o)).join("")}</svg>`;
}

/** t is /data/today.json; scans is days.json: every scan by its day. */
export function landingHtml(tpl: string, t: Today | null, scans: Record<string, ScanMeta> = {}): string {
  if (!t || !t.rising.length || !t.n90) return tpl.replace(PROOF, "");
  const days = Object.keys(scans).sort(), scan = scans[days[days.length - 1]] ?? {};
  // the platforms where most launches made it
  const plats = t.platforms.filter((p) => p.n90).sort((a, b) => b.hit / b.n90 - a.hit / a.n90).slice(0, LANDING_PLATFORMS);
  const bar = (p: Today["platforms"][number]) => `<li><span translate="no">${esc(p.label)}</span><b>${num(p.hit)} of ${num(p.n90)}</b></li>`;
  const fill: Record<string, string> = {
    n90: num(t.n90), hit: num(t.hit), hitUsers: num(TODAY.hitUsers), days: String(TODAY.launchDays), day: esc(t.day),
    rising: num(t.rising.length), ids: num(scan.ids ?? 0), new: num(scan.new ?? 0), gone: num(scan.gone ?? 0),
    dawn: dawnSvg(t.rising), top: esc(scan.top ?? ""), checked: num(scan.checked ?? 0),
    go: num(scan.go ?? 0), watch: num(scan.watch ?? 0), skip: num(scan.skip ?? 0), open: num(t.open.length), platforms: plats.map(bar).join("\n"), rows: t.rising.slice(0, LANDING_ROWS).map(row).join("\n"),
  };
  return tpl.replace(/<!--\/?proof-->/g, "").replace(/\{\{(\w+)\}\}/g, (all, k: string) => fill[k] ?? all);
}
