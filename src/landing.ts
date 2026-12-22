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
interface Kat { body: string; shade: string; belly: string; mask: string; h: number; head: number; turn: number; tilt: number; pose: "stand" | "point" | "sit" }
/** Where each stands (x, size, mirrored or not) and how it looks: two left of the sun, the tall one right of it. */
const KATS: [number, number, boolean, Kat][] = [
  [44, 1.32, false, { body: "#e9c48f", shade: "#c79a5c", belly: "#fff1dc", mask: "#5a3d26", h: 24, head: 1.12, turn: 0.5, tilt: -8, pose: "sit" }],
  [112, 1.36, false, { body: "#c98f58", shade: "#9c683a", belly: "#ecc79c", mask: "#3a2414", h: 52, head: 1.02, turn: 0.7, tilt: -6, pose: "point" }],
  [520, 1.4, true, { body: "#ff7a1a", shade: "#c9540a", belly: "#ffc089", mask: "#2a1a10", h: 74, head: 1, turn: 1, tilt: -4, pose: "stand" }],
];
const r1 = (n: number) => Math.round(n * 10) / 10;
function kat(x: number, y: number, k: number, flip: boolean, o: Kat): string {
  const { body: B, shade: S, belly: L, mask: M, h: H, turn: t } = o, sit = o.pose === "sit", w0 = sit ? 19 : 15, w1 = 11;
  // an arm is drawn over its own darker edge so it reads against the body, and ends in a pale paw
  const arm = (x1: number, y1: number, x2: number, y2: number) =>
    `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${S}" stroke-width="8.5" stroke-linecap="round"/><path d="M${x1} ${y1}L${x2} ${y2}" stroke="${B}" stroke-width="5.5" stroke-linecap="round"/>` +
    `<circle cx="${x2}" cy="${y2}" r="4.4" fill="${L}" stroke="${S}" stroke-width="1.2"/>`;
  const tail = sit
    ? `<path d="M12 -4q30 4 38 -10" fill="none" stroke="${B}" stroke-width="5" stroke-linecap="round"/><circle cx="50" cy="-14" r="3" fill="${M}"/>`
    : `<path d="M-10 -3q-28 6 -40 -12" fill="none" stroke="${B}" stroke-width="5" stroke-linecap="round"/><circle cx="-50" cy="-15" r="3" fill="${M}"/>`;
  const torso = (a: number, b: number, top: number, foot: number) =>
    `M${r1(-a)} ${foot}C${r1(-a - (a === w0 ? 3 : 0))} ${r1(-H * 0.45)} ${r1(-b)} ${r1(-H * 0.8)} ${r1(-b)} ${top}H${r1(b)}C${r1(b)} ${r1(-H * 0.8)} ${r1(a + (a === w0 ? 3 : 0))} ${r1(-H * 0.45)} ${r1(a)} ${foot}Z`;
  const eye = (cx: number, rot: number) => `<ellipse cx="${r1(cx)}" cy="-2" rx="5.2" ry="4.4" fill="${M}" transform="rotate(${rot} ${r1(cx)} -2)"/>`;
  const pupil = (cx: number) => `<circle cx="${r1(cx)}" cy="-2.5" r="2.3" fill="#0b0b0b"/><circle cx="${r1(cx + 0.7)}" cy="-3.3" r=".9" fill="#fff"/>`;
  const held = sit ? `<rect x="-7.5" y="-21.5" width="15" height="15" rx="3.3" fill="#ff7a1a" transform="rotate(8 0 -14)"/>` : "";
  const arms = sit ? held + arm(-w1, -H + 8, -8, -11) + arm(w1, -H + 8, 8, -11)
    : o.pose === "point" ? arm(-w1 + 1, -H + 10, -w1 - 1, -H + 31) + arm(w1 - 1, -H + 9, w1 + 19, -H - 4)
    : arm(-w1 + 1, -H + 10, -5, -H + 33) + arm(w1 - 1, -H + 10, 5, -H + 33);
  return `<g transform="translate(${x} ${y}) scale(${flip ? -k : k} ${k})">${tail}<ellipse cx="-9" cy="-2" rx="8" ry="4" fill="${B}"/><ellipse cx="9" cy="-2" rx="8" ry="4" fill="${B}"/>` +
    `<path d="${torso(w0, w1, -H, -4)}" fill="${B}"/><path d="${torso(w0 * 0.55, w1 * 0.55, -H + 2, -5)}" fill="${L}"/>` +
    `<g transform="translate(0 ${r1(-H - 9 * o.head)}) rotate(${o.tilt}) scale(${o.head})">` +
    `<ellipse cx="${r1(-16 - t * 2)}" cy="-1" rx="4.5" ry="5" fill="${M}"/><ellipse cx="${r1(16 - t * 2)}" cy="-1" rx="4.5" ry="5" fill="${M}"/>` +
    `<ellipse rx="18" ry="14.5" fill="${B}"/><ellipse cx="${r1(t * 7)}" cy="7" rx="8.5" ry="6.5" fill="${L}"/>` +
    eye(-8 + t * 5, -18) + eye(8 + t * 5, 18) + pupil(-7.5 + t * 6) + pupil(8.5 + t * 6) +
    `<ellipse cx="${r1(t * 9)}" cy="4.5" rx="2.6" ry="1.9" fill="#0b0b0b"/><path d="M${r1(t * 9 - 3)} 8.5q3 2.2 6 0" fill="none" stroke="#0b0b0b" stroke-linecap="round"/></g>` +
    arms + `</g>`;
}

/**
 * The hero's picture: a sun rising over the horizon, built of small tiles, an extension each, with the extensions
 * taking off today floating above it in the accent (each a link to its page), and three meerkats watching.
 * It is drawn in the page's own text colour on the page's own background. A third of the tiles twinkle and the
 * floating ones bob, each at its own pace. The shades and paces come from a fixed sequence, so the same build
 * draws the same picture.
 */
export function dawnSvg(rising: Today["rising"]): string {
  let seed = 97;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cx = 292, gy = 330, cy = gy - 48, R = 152, step = 16, z = 13, glyphs = ["", `<circle r="2.6"/>`, `<rect x="-2.6" y="-1.1" width="5.2" height="2.2" rx=".8"/>`, `<path d="M-2.6 2.6L0-2.6l2.6 5.2z"/>`];
  let tiles = "";
  for (let y = gy - step / 2 - 2; y > cy - R - 8; y -= step) for (let x = cx - R + 4; x <= cx + R; x += step) {
    const d = Math.hypot(x - cx, y - cy);
    if (d > R) continue;
    const op = r1(Math.min(1, 0.36 + 0.55 * rnd() * (1.6 - d / R))), g = glyphs[Math.floor(rnd() * 4)];
    const tw = rnd() < 0.34 ? ` class="tw" style="--d:${r1(2.4 + rnd() * 3.6)}s;--o:${r1(-rnd() * 6)}s"` : "";
    tiles += `<g transform="translate(${r1(x)} ${r1(y)})"><g${tw}><rect x="${-z / 2}" y="${-z / 2}" width="${z}" height="${z}" rx="2.9" opacity="${op}"/>${g ? `<g class="gl">${g}</g>` : ""}</g></g>`;
  }
  const spots: [number, number, number][] = [[-70, -16, -12], [6, -32, 8], [84, -12, 20], [-140, 40, -20], [144, 46, 14]];
  const sparks = rising.slice(0, LANDING_SPARKS).map((x, i) => {
    const [dx, dy, rot] = spots[i];
    return `<a href="/item?id=${esc(x.id)}" style="--i:${i};--d:${r1(3 + rnd() * 2)}s"><title>${esc(x.name)}, ${num(x.users)} users</title><g transform="translate(${cx + dx} ${cy - R + dy}) rotate(${rot})"><rect x="-8" y="-8" width="16" height="16" rx="3.5" fill="#ff7a1a"/></g></a>`;
  }).join("");
  let grass = "";
  for (let i = 0; i < 40; i++) {
    const x = r1(6 + rnd() * 570), h = r1(4 + rnd() * 9), lean = r1((rnd() - 0.5) * 5);
    if (x < 150 || (x > 478 && x < 560)) continue;
    grass += `<path d="M${x} ${gy}l${lean} ${-h}"/>`;
  }
  return `<svg viewBox="0 86 584 256" role="img" aria-label="A sun built of small tiles rises over the horizon while three meerkats watch">` +
    `<g class="lpsun">${tiles}</g><g class="lpsparks">${sparks}</g><path d="M0 ${gy}H584" stroke="currentColor" stroke-width="1.5"/>` +
    `<g stroke="currentColor" stroke-opacity=".45">${grass}</g>${[KATS[1], KATS[0], KATS[2]].map(([x, k, flip, o]) => kat(x, gy, k, flip, o)).join("")}</svg>`;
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
