/**
 * The landing page (/): web/landing/index.html with the latest scan's numbers and the hero's picture written into it by the build, so
 * the page is plain HTML a search engine reads without running anything. The part between <!--proof--> and
 * <!--/proof--> shows real numbers and extensions from the latest scan; a build with no data leaves those parts out.
 */
import { TODAY, type Today } from "./today";
import { prototypePrompt, type Brief } from "./brief";
import { PANEL_PAGE } from "./gate";
import { SAMPLE_SITE, samples, type Sample } from "./sample";
import { statusCls, termChart } from "../web/components/termchart";
import { COATS, place, point, r1, sit, stand } from "./meerkat";
import { zh } from "../web/shell/zh";
import { shareHead } from "./share";
import { ORIGIN } from "./summary";
import { toZh } from "./tozh";

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const num = (n: number) => n.toLocaleString("en-US");
/** Extensions shown on the landing page. */
export const LANDING_ROWS = 6;
/** Platforms shown on the landing page. */
export const LANDING_PLATFORMS = 4;
const PROOF = /<!--proof-->[\s\S]*?<!--\/proof-->/g;

/** One extension that took off: its name, users, age and how many extensions its publisher has. */
const row = (x: Today["rising"][number]) =>
  `<tr><td><a class="nm" href="/app/item?id=${esc(x.id)}"><img class="ico" src="/icon/${esc(x.id)}?s=64" width="18" height="18" alt="" loading="lazy"><span translate="no">${esc(x.name)}</span></a></td>` +
  `<td class="n">${num(x.users)}</td><td class="n">${x.age === null ? "" : `${num(x.age)} ${x.age === 1 ? "day" : "days"} ago`}</td>` +
  `<td class="meta hide-s">${x.pubN > 1 ? `${num(x.pubN)} extensions` : "first extension"}</td></tr>`;

/** One scan as days.json has it. */
export interface ScanMeta { ids?: number; new?: number; gone?: number; checked?: number; go?: number; watch?: number; skip?: number; top?: string }
/** Extensions that float above the sun in the hero, in the accent. */
export const LANDING_SPARKS = 5;

const { cream, brown, orange } = COATS;

/**
 * The footer's picture: the ground with a row of burrows, a meerkat on watch in most of them, each as far out as it
 * dares, and what one of them brought home beside the empty one. Each ducks or rises now and then at its own pace.
 * It is decoration, so it says nothing to a screen reader. Like the hero it is drawn from a fixed sequence.
 */
export function lookoutsSvg(): string {
  let seed = 97;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const W = 1120, H = 150, gy = 112;
  const small = stand(cream, { tilt: -7, x: 1.2 }), middle = stand(brown, { tilt: -4, x: 1.6 }), big = stand(orange, { tilt: 3, x: 1.4 });
  // where the burrow is, how wide, who is in it, how far below the ground its feet are, and how far it moves (down is more)
  const holes: [number, number, string | null, number, number, boolean][] = [
    [112, 1.5, small, 26, 16, false], [325, 1.7, middle, 40, -18, false], [560, 1.9, big, 12, 22, false],
    [795, 1.5, null, 0, 0, false], [1000, 1.4, middle, 24, 14, true],
  ];
  let grass = "", stones = "";
  for (let i = 0; i < 64; i++) {
    const x = r1(rnd() * W), h = r1(4 + rnd() * 8), lean = r1((rnd() - 0.5) * 5);
    if (holes.some(([hx, k]) => Math.abs(hx - x) < 24 * k)) continue;
    grass += `<path d="M${x} ${gy}l${lean} ${-h}"/>`;
  }
  for (let i = 0; i < 46; i++) {
    const z = r1(4 + rnd() * 4);
    stones += `<rect x="${r1(rnd() * W)}" y="${r1(gy + 9 + rnd() * 24)}" width="${z}" height="${z}" rx="${r1(z * 0.22)}" opacity="${r1(0.08 + rnd() * 0.12)}"/>`;
  }
  const clips = holes.map(([x, k], i) => `<clipPath id="lk${i}"><path d="M${x - 44} 0H${x + 44}V${gy}a${r1(22 * k)} ${r1(4.6 * k)} 0 0 1 -88 0z"/></clipPath>`).join("");
  const burrows = holes.map(([x, k, o, deep, move, flip], i) =>
    `<ellipse cx="${x}" cy="${gy}" rx="${r1(22 * k)}" ry="${r1(4.6 * k)}" fill="var(--surface-2)" stroke="currentColor" stroke-opacity=".5" stroke-width="1.2"/>` +
    (o ? `<g clip-path="url(#lk${i})"><g class="peek" style="--h:${move}px;--d:${r1(7 + rnd() * 5)}s;--o:${r1(-rnd() * 9)}s">${place(x, gy + r1(deep * k), k, flip, o)}</g></g>` : "")).join("");
  const loot = [[0, 0, -8], [15, 2, 10], [8, -12, 4]].map(([dx, dy, rot]) => `<rect x="${838 + dx! - 6}" y="${gy - 8 + dy! - 6}" width="12" height="12" rx="2.6" fill="#ff7a1a" transform="rotate(${rot} ${838 + dx!} ${gy - 8 + dy!})"/>`).join("");
  return `<svg class="footart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs>${clips}</defs>` +
    `<g stroke="currentColor" stroke-opacity=".4" stroke-width="1.2" stroke-linecap="round">${grass}</g><path d="M0 ${gy}H${W}" stroke="currentColor" stroke-width="1.5"/>` +
    `<g fill="currentColor">${stones}</g>${burrows}${loot}</svg>`;
}

/**
 * The hero's picture: the store as a world. A planet built of small tiles, an extension each, so large that only the
 * top of it fits in the window; day breaks along its edge, so the tiles are brightest there and fade into the dark
 * below. The extensions taking off today have left the ground and float above it in the accent (each named, and a
 * link to its page). Three meerkats stand on the edge, small against it,; a few far tiles are stars.
 * It is as wide as the window, and a narrow window sees the middle of it. A third of the tiles twinkle and the
 * floating ones bob, each at its own pace. The shades and paces come from a fixed sequence, so the same build draws
 * the same picture.
 */
export function dawnSvg(rising: Today["rising"]): string {
  let seed = 97;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const W = 1440, H = 640, cx = W / 2, cy = 1500, R = 1360, pitch = 25;
  /** The ground under x: how high the edge is there, and how far it leans. */
  let edge = (x: number) => ({ y: cy - Math.sqrt(R * R - (x - cx) ** 2), lean: (Math.asin((x - cx) / R) * 180) / Math.PI });
  let tiles = "", depth = 0;
  const V = process.env.PLANET ?? "";
  if (V === "J") {
    // dunes: three long ridges, each one flat tone, the nearest the darkest. The meerkats stand on its crest
    const g = (x: number, m: number, w: number) => Math.exp(-(((x - m) / w) ** 2));
    const ridge = [
      (x: number) => 188 - 80 * g(x, 360, 300) - 36 * g(x, 1300, 240),
      (x: number) => 240 - 96 * g(x, 120, 300) - 52 * g(x, 760, 280),
      (x: number) => 300 - 150 * g(x, 1012, 340) - 40 * g(x, 300, 260),
    ];
    const tone = [0.06, 0.1, 0.17];
    ridge.forEach((f, k) => {
      let d = `M-20 ${H + 20} L-20 ${r1(f(-20))}`;
      for (let x = 0; x <= W + 20; x += 20) d += ` L${x} ${r1(f(x))}`;
      tiles += `<path d="${d} L${W + 20} ${H + 20}Z" opacity="${tone[k]}"/>`;
    });
    // the lee side of the nearest dune, in shade
    { const f = ridge[2]; let d = `M1012 ${r1(f(1012))}`; for (let x = 1032; x <= W + 20; x += 20) d += ` L${x} ${r1(f(x))}`; tiles += `<path d="${d} L${W + 20} ${H + 20} L760 ${H + 20} Q900 330 1012 ${r1(f(1012))}Z" opacity=".07"/>`; }
    tiles = `<g fill="currentColor">${tiles}</g>`;
    const f = ridge[2]; edge = (x: number) => ({ y: f(x), lean: (Math.atan((f(x + 4) - f(x - 4)) / 8) * 180) / Math.PI });
  } else if (V === "K") {
    // steps: a few large blocks, a chart you could stand on. The meerkats are on the highest
    const top = [330, 296, 310, 258, 222, 242, 124, 170, 236], shade = [0.07, 0.1, 0.08, 0.13, 0.1, 0.16, 0.22, 0.12, 0.15];
    top.forEach((y, i) => { tiles += `<path d="M${-20 + i * 160} ${H + 20} V${y + 12} q0 -12 12 -12 h126 q12 0 12 12 V${H + 20}Z" opacity="${shade[i]}"/>`; });
    tiles = `<g fill="currentColor">${tiles}</g>`;
    edge = (x: number) => ({ y: top[Math.max(0, Math.min(8, Math.floor((x + 25) / 160)))], lean: 0 });
  } else if (V === "H" || V === "I") {
    // larger tiles laid close, lit as the first drawing was: bright where day comes over the edge, each tile its own shade
    const big = V === "I", P = big ? 62 : 44, T = big ? 50 : 36, rings = big ? 8 : 10;
    for (let ring = 0; ring < rings; ring++) {
      const flat = Math.min(1, 0.36 + ring * (big ? 0.15 : 0.11)), tall = r1(T * flat), r = R - depth - tall / 2 - 1;
      depth += tall + 3;
      const step = P / r, from = -Math.asin(Math.min(1, (cx + P) / r)), n = Math.ceil((-2 * from) / step);
      for (let i = 0; i <= n; i++) {
        const a = from + i * step + (ring % 2 ? step / 2 : 0), x = cx + r * Math.sin(a), y = cy - r * Math.cos(a);
        const roll = rnd();
        if (y > H + 30 || x < -P || x > W + P) continue;
        const light = Math.exp(-(R - r) / 150) * Math.exp(-((x - cx) ** 2) / (2 * 560 ** 2));
        const fade = Math.max(0, Math.min(1, (H - 24 - y) / 240));
        const op = r1(fade * Math.min(1, (0.05 + 0.1 * roll) * Math.max(0, 1 - (R - r) / 340) + light * (0.45 + 0.55 * roll)) * 100) / 100;
        if (op < 0.02) continue;
        tiles += `<rect x="${r1(-(P - 3) / 2)}" y="${r1(-tall / 2)}" width="${P - 3}" height="${tall}" rx="${r1(Math.min(big ? 7 : 5, tall / 3.4))}" opacity="${op}" transform="translate(${r1(x)} ${r1(y)}) rotate(${r1((a * 180) / Math.PI)})"/>`;
      }
    }
  } else if (V === "G") {
    // the same tiles, laid close: thin seams, one even tone that only follows the light, nothing blinking
    const P = 30;
    for (let ring = 0; ring < 14; ring++) {
      const flat = Math.min(1, 0.34 + ring * 0.085), tall = r1(24 * flat), r = R - depth - tall / 2 - 1;
      depth += tall + 2.2;
      const step = P / r, from = -Math.asin(Math.min(1, (cx + 30) / r)), n = Math.ceil((-2 * from) / step);
      for (let i = 0; i <= n; i++) {
        const a = from + i * step + (ring % 2 ? step / 2 : 0), x = cx + r * Math.sin(a), y = cy - r * Math.cos(a);
        const roll = rnd();
        if (y > H + 16 || x < -20 || x > W + 20) continue;
        const light = Math.exp(-(R - r) / 170) * Math.exp(-((x - cx) ** 2) / (2 * 600 ** 2));
        const fade = Math.max(0, Math.min(1, (H - 24 - y) / 240));
        const op = r1(fade * (0.07 + light * (0.2 + 0.04 * roll)) * 100) / 100;
        if (op < 0.02) continue;
        tiles += `<rect x="-13.9" y="${r1(-tall / 2)}" width="27.8" height="${tall}" rx="${r1(Math.min(3, tall / 4))}" opacity="${op}" transform="translate(${r1(x)} ${r1(y)}) rotate(${r1((a * 180) / Math.PI)})"/>`;
      }
    }
  } else if (V === "A") {
    // large tiles, few rings, even tone
    const P = 66;
    for (let ring = 0; ring < 7; ring++) {
      const flat = Math.min(1, 0.4 + ring * 0.16), tall = r1(50 * flat), r = R - depth - tall / 2 - 2;
      depth += tall + 14 * flat + 2;
      const step = P / r, from = -Math.asin(Math.min(1, (cx + 60) / r)), n = Math.ceil((-2 * from) / step);
      for (let i = 0; i <= n; i++) {
        const a = from + i * step + (ring % 2 ? step / 2 : 0), x = cx + r * Math.sin(a), y = cy - r * Math.cos(a);
        const roll = rnd();
        if (y > H + 30 || x < -40 || x > W + 40) continue;
        const light = Math.exp(-(R - r) / 190) * Math.exp(-((x - cx) ** 2) / (2 * 620 ** 2));
        const fade = Math.max(0, Math.min(1, (H - 24 - y) / 260));
        const op = r1(fade * (0.05 + light * (0.2 + 0.12 * roll)) * 100) / 100;
        if (op < 0.02) continue;
        tiles += `<rect x="-25" y="${r1(-tall / 2)}" width="50" height="${tall}" rx="${r1(Math.min(11, tall / 2.6))}" opacity="${op}" transform="translate(${r1(x)} ${r1(y)}) rotate(${r1((a * 180) / Math.PI)})"/>`;
      }
    }
  } else if (V === "D" || V === "E" || V === "F") {
    // a point on the world: across the picture and how deep below the edge
    const at = (x: number, d: number) => { const r = R - d, a = Math.asin(Math.max(-1, Math.min(1, (x - cx) / r))); return [r1(cx + r * Math.sin(a)), r1(cy - r * Math.cos(a))]; };
    const arc = (d: number) => { const r = R - d, y = r1(cy - Math.sqrt(Math.max(0, r * r - (cx + 20) ** 2))); return { r, y }; };
    const body = (d: number, o: number) => { const k = arc(d); return `<path d="M-20 ${H + 20} L-20 ${k.y} A${k.r} ${k.r} 0 0 1 ${W + 20} ${k.y} L${W + 20} ${H + 20}Z" opacity="${o}"/>`; };
    if (V === "D") {
      // the sea, one flat tone, and a few large lands on it
      tiles += body(0, 0.07);
      const lands: [number, number, number, number, number][] = [[300, 64, 260, 70, -12], [640, 40, 170, 30, -2], [800, 130, 320, 90, 3], [1200, 70, 220, 56, 15], [480, 200, 230, 80, -6], [1080, 240, 280, 90, 9], [130, 210, 200, 80, -20]];
      for (const [x, d, w, h, rot] of lands) {
        const [px, py] = at(x, d), f = Math.min(1, 0.45 + d / 260);
        const hh = h * f, q = (dx: number, dy: number) => `${r1(dx * w)} ${r1(dy * hh)}`;
        tiles += `<path transform="translate(${px} ${py}) rotate(${rot})" opacity=".16" d="M${q(-0.5, 0.05)} C${q(-0.52, -0.35)} ${q(-0.2, -0.55)} ${q(0.02, -0.42)} C${q(0.2, -0.3)} ${q(0.3, -0.56)} ${q(0.46, -0.3)} C${q(0.58, -0.08)} ${q(0.44, 0.2)} ${q(0.3, 0.26)} C${q(0.12, 0.34)} ${q(0.1, 0.52)} ${q(-0.1, 0.46)} C${q(-0.3, 0.4)} ${q(-0.48, 0.36)} ${q(-0.5, 0.05)}Z"/>`;
      }
    } else if (V === "E") {
      // wide bands, each one flat tone, lighter with depth
      const cuts = [0, 34, 82, 150, 240, 360], tone = [0.2, 0.15, 0.11, 0.075, 0.045];
      for (let i = 0; i < tone.length; i++) tiles += body(cuts[i], tone[i] - (tone[i + 1] ?? 0));
    } else {
      // a patchwork without gaps: large fields that touch, each one flat tone
      const cuts = [0, 40, 96, 170, 262, 380], width = [150, 190, 230, 280, 340];
      tiles += body(0, 0.05);
      for (let i = 0; i < 5; i++) {
        const d0 = cuts[i], d1 = cuts[i + 1], r0 = R - d0, r1_ = R - d1; let x = -40 - rnd() * width[i];
        while (x < W + 40) {
          const w = width[i] * (0.7 + rnd() * 0.7), o = r1((0.02 + rnd() * 0.13) * (1 - i * 0.13) * 100) / 100;
          const a0 = Math.asin(Math.max(-1, Math.min(1, (x - cx) / r0))), a1 = Math.asin(Math.max(-1, Math.min(1, (x + w - cx) / r0)));
          const P = (r: number, a: number) => `${r1(cx + r * Math.sin(a))} ${r1(cy - r * Math.cos(a))}`;
          tiles += `<path opacity="${o}" d="M${P(r0, a0)} A${r0} ${r0} 0 0 1 ${P(r0, a1)} L${P(r1_, a1)} A${r1_} ${r1_} 0 0 0 ${P(r1_, a0)}Z"/>`;
          x += w;
        }
      }
    }
    tiles = `<g fill="currentColor">${tiles}</g>`;
    const k = arc(0); tiles += `<path d="M-20 ${k.y} A${R} ${R} 0 0 1 ${W + 20} ${k.y}" fill="none" stroke="currentColor" stroke-width="2" opacity=".85"/>`;
  } else if (V === "B" || V === "C") {
    // a solid world: one smooth body, lit from the top
    tiles += `<defs><linearGradient id="lpbody" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".16"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>`;
    tiles += `<path d="M-20 ${H} L-20 ${r1(edge(0).y + 4)} A${R} ${R} 0 0 1 ${W + 20} ${r1(edge(W).y + 4)} L${W + 20} ${H}Z" fill="url(#lpbody)"/>`;
    tiles += `<path d="M-20 ${r1(edge(-20).y)} A${R} ${R} 0 0 1 ${W + 20} ${r1(edge(W + 20).y)}" fill="none" stroke="currentColor" stroke-width="2" opacity=".85"/>`;
    if (V === "B") {
      // a few tiles lie on it, far apart, like lit windows
      for (let i = 0; i < 26; i++) {
        const x = 60 + rnd() * (W - 120), d = 26 + rnd() * 210, r = R - d, a = Math.asin((x - cx) / r), y = cy - r * Math.cos(a);
        const flat = Math.min(1, 0.4 + d / 200), z = 16 + rnd() * 10, o = r1((0.1 + rnd() * 0.22) * Math.max(0, 1 - d / 260) * 100) / 100;
        tiles += `<rect x="${r1(-z / 2)}" y="${r1((-z * flat) / 2)}" width="${r1(z)}" height="${r1(z * flat)}" rx="${r1(z * flat * 0.24)}" opacity="${o}" transform="translate(${r1(x)} ${r1(y)}) rotate(${r1((a * 180) / Math.PI)})"/>`;
      }
    } else {
      // three quiet lines of latitude, and one row of tiles standing on the edge like a skyline
      for (const d of [46, 108, 190]) { const r = R - d; tiles += `<path d="M-20 ${r1(cy - Math.sqrt(r * r - (cx + 20) ** 2))} A${r} ${r} 0 0 1 ${W + 20} ${r1(cy - Math.sqrt(r * r - (cx + 20) ** 2))}" fill="none" stroke="currentColor" stroke-width="1" opacity="${r1((0.16 - d / 1600) * 100) / 100}"/>`; }
      for (let x = 30; x < W; x += 44 + rnd() * 30) {
        if (x > 930 && x < 1100) continue;
        const g = edge(x), h = 8 + rnd() * 22, w = 20 + rnd() * 14, o = r1((0.14 + rnd() * 0.3) * 100) / 100;
        tiles += `<rect x="${r1(-w / 2)}" y="${r1(-h)}" width="${r1(w)}" height="${r1(h)}" rx="3" opacity="${o}" transform="translate(${r1(x)} ${r1(g.y)}) rotate(${r1(g.lean)})"/>`;
      }
    }
  } else
  for (let ring = 0; ring < 17; ring++) {
    // near the edge the rings are seen from the side, so they are thin and close together
    const flat = Math.min(1, 0.34 + ring * 0.085), tall = r1(17 * flat), r = R - depth - tall / 2 - 1.5;
    depth += tall + 5 * flat + 1.5;
    const step = pitch / r, from = -Math.asin(Math.min(1, (cx + 24) / r)), n = Math.ceil((-2 * from) / step);
    for (let i = 0; i <= n; i++) {
      const a = from + i * step + (ring % 2 ? step / 2 : 0), x = cx + r * Math.sin(a), y = cy - r * Math.cos(a);
      const roll = rnd(), blink = rnd(), pace = rnd(), start = rnd();
      if (y > H + 12 || x < -16 || x > W + 16) continue;
      // day comes over the edge from the middle of the picture: bright there, dark below and far to the sides
      const light = Math.exp(-(R - r) / 150) * Math.exp(-((x - cx) ** 2) / (2 * 560 ** 2));
      const fade = Math.max(0, Math.min(1, (H - 24 - y) / 240));
      const op = r1(fade * Math.min(1, (0.05 + 0.1 * roll) * Math.max(0, 1 - (R - r) / 340) + light * (0.45 + 0.55 * roll)) * 100) / 100;
      if (op * fade < 0.02) continue;
      const tw = blink < 0.3 && op > 0.2 ? ` class="tw" style="--d:${r1(2.4 + pace * 3.6)}s;--o:${r1(-start * 6)}s"` : "";
      tiles += `<rect${tw} x="-9" y="${r1(-tall / 2)}" width="18" height="${tall}" rx="${r1(Math.min(3.6, tall / 2.6))}" opacity="${op}" transform="translate(${r1(x)} ${r1(y)}) rotate(${r1((a * 180) / Math.PI)})"/>`;
    }
  }
  let stars = "";
  for (let i = 0; i < 70; i++) {
    const x = r1(rnd() * W), y = r1(rnd() * 330), z = r1(2 + rnd() * 3.4), o = r1((0.12 + rnd() * 0.4) * 100) / 100;
    if (y > edge(x).y - 26) continue;
    stars += `<rect x="${x}" y="${y}" width="${z}" height="${z}" rx="${r1(z * 0.22)}" opacity="${o}"/>`;
  }
  // the sky's own light, small: a sun of tiles with rays by day, a crescent of tiles by night. The page shows the one its theme calls for
  const disc = (ox: number, oy: number, rad: number, keep: (dx: number, dy: number) => boolean) => {
    let out = "";
    for (let dy = -rad; dy <= rad; dy += 5) for (let dx = -rad; dx <= rad; dx += 5) if (Math.hypot(dx, dy) <= rad && keep(dx, dy)) out += `<rect x="${ox + dx - 2}" y="${oy + dy - 2}" width="4" height="4" rx="1"/>`;
    return out;
  };
  const lx = V === "J" || V === "K" ? 866 : 1078, ly = V === "J" || V === "K" ? 46 : 50;
  const rays = Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5; return `<rect x="-2.4" y="-5" width="4.8" height="10" rx="1.3" transform="translate(${r1(lx + 41 * Math.sin(a))} ${r1(ly - 41 * Math.cos(a))}) rotate(${i * 36})"/>`; }).join("");
  const sun = `<g class="lpday" fill="#f0a81e">${disc(lx, ly, 25, () => true)}${rays}</g>`;
  const moon = `<g class="lpnite" fill="currentColor">${disc(lx, ly, 25, (dx, dy) => Math.hypot(dx - 9, dy + 6) > 19.5)}</g>`;
  // by day a few clouds of tiles drift where the stars were
  const cloud = (ox: number, oy: number, rows: number[][]) => rows.map((row, j) => row.map((dx) => `<rect x="${ox + dx * 11}" y="${oy + j * 11}" width="9" height="9" rx="2"/>`).join("")).join("");
  const clouds = `<g class="lpday lpclouds" fill="currentColor">${cloud(96, 112, [[1, 2, 3], [0, 1, 2, 3, 4, 5]])}${cloud(548, 26, [[2, 3], [0, 1, 2, 3, 4]])}${cloud(1284, 30, [[1, 2, 3, 4], [0, 1, 2, 3, 4, 5, 6]])}</g>`;
  // where each floating tile is: across the picture, how high above the ground, and how it is turned
  const spots: [number, number, number][] = [[452, 62, -12], [700, 76, 8], [236, 60, -20], [1150, 84, 16], [1330, 52, 14]];
  const short = (s: string) => (s.length > 18 ? s.slice(0, 17).trimEnd() + "…" : s);
  const sparks = rising.slice(0, LANDING_SPARKS).map((x, i) => {
    const [sx, up, rot] = spots[i], sy = r1(edge(sx).y - up), far = sx > 1200, tx = far ? sx - 22 : sx + 22;
    return `<a href="/app/item?id=${esc(x.id)}" style="--i:${i};--d:${r1(3 + rnd() * 2)}s"><title>${esc(x.name)}, ${num(x.users)} users</title><g transform="translate(${sx} ${sy}) rotate(${rot})"><rect x="-11" y="-11" width="22" height="22" rx="4.8" fill="#ff7a1a"/></g>` +
      `<text x="${tx}" y="${r1(sy - 1)}"${far ? ' text-anchor="end"' : ""}><tspan class="nm" translate="no">${esc(short(x.name))}</tspan><tspan class="us" x="${tx}" dy="16">${num(x.users)} users</tspan></text></a>`;
  }).join("");
  // the three stand on the edge, each upright on its own patch of ground: small, so the world is large
  const on = (x: number, k: number, flip: boolean, figure: string) => { const g = edge(x); return `<g transform="translate(${x} ${r1(g.y + 1)}) rotate(${r1(g.lean)})">${place(0, 0, k, flip, figure)}</g>`; };
  const cats = on(1004, 1.45, false, point(brown, { tilt: -4, x: 1.6 })) + on(962, 1.15, false, sit(cream, { tilt: -7, x: 1.2 })) + on(1062, 1.8, true, stand(orange, { tilt: 3, x: 1.4 }));
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMin slice" role="img" aria-label="A world built of small tiles, so large that only its edge shows, under a small sun by day and a moon by night, with three meerkats standing on it">` +
    `<g class="lpstars lpnite" fill="currentColor">${stars}</g>${clouds}${sun}${moon}<g class="lpsun">${tiles}</g>${cats}<g class="lpsparks">${sparks}</g></svg>`;
}

const CALL: Record<string, [string, string]> = { GO: ["Build now", "go"], WATCH: ["Watch", "watch"], SKIP: ["Skip", "dorm"] };
const call = (v: string) => { const [word, dot] = CALL[v] ?? CALL.SKIP!; return `<span class="chipst" style="--dot:var(--${dot})"><i></i>${word}</span>`; };
const ago = (n: number | null) => (n === null ? "" : `${num(n)} ${n === 1 ? "day" : "days"} ago`);

const stat = (s: string) => `<span class="chipst ${statusCls(s)}"><i></i>${esc(s)}</span>`;
const left = (b: Brief) => (b.days_left === null ? "" : num(b.days_left));
/** Shown wherever made-up keywords stand in for the scan's. */
const SAMPLE_NOTE = `<p class="lpsample">Sample data, made up to show how it works</p>`;

/** One example keyword as the check page answers it: the call, why, the numbers behind it, who is there. */
function reading(x: Sample): string {
  const b = x.brief;
  const rivals = b.rivals.slice(0, 3).map((r) => `<li><span translate="no">${esc(r.name)}</span><span class="lpwhen">${ago(r.age)}</span><b>${num(r.users)}</b></li>`).join("");
  return `<p class="lpdemohead"><b translate="no">${esc(x.term)}</b>${call(x.v.verdict)}</p><p class="lpwhy">${esc(x.v.reasons)}</p>` +
    `<dl><div><dt>Status</dt><dd>${stat(x.v.status)}</dd></div><div><dt>First extension</dt><dd>${ago(b.wave_days)}</dd></div><div><dt>Extensions in</dt><dd>${num(b.entrants)}</dd></div>` +
    `<div><dt>Days left</dt><dd>${left(b)}</dd></div><div><dt>Early score</dt><dd>${x.v.early}<span class="lpof"> /100</span></dd></div></dl>` +
    `<p class="lpsub"><span>Biggest with this keyword</span><span>Users</span></p><ul class="lprivals">${rivals}</ul>`;
}

/** Check an idea, to try: a keyword to pick, and the answer the check page would give for it. */
function checkDemo(all: Sample[]): string {
  const picks = ["lumen chat export", "reel captions offline", "pdf to markdown", "recipe unit converter"].map((t) => all.find((x) => x.term === t)).filter((x): x is Sample => !!x);
  return `<div class="lptry" data-pick>${SAMPLE_NOTE}<div class="lppicks" role="group" aria-label="Sample keywords">` +
    picks.map((x, i) => `<button type="button" data-show="${i}" aria-pressed="${i === 0}" translate="no">${esc(x.term)}</button>`).join("") + `</div>` +
    picks.map((x, i) => `<div class="lpdemo lpreading" data-panel="${i}"${i ? " hidden" : ""}>${reading(x)}</div>`).join("") + `</div>`;
}

const ORDER: Record<string, number> = { GO: 0, WATCH: 1, SKIP: 2 };
/** The keyword table, to try: filter by call, sort by a column, open a row for its trend. */
function tableDemo(all: Sample[]): string {
  const rows = [...all].sort((a, b) => ORDER[a.v.verdict]! - ORDER[b.v.verdict]! || b.v.early - a.v.early).map((x) => {
    const b = x.brief, lead = b.rivals.filter((r) => (r.age ?? 999) <= 120)[0]?.users ?? 0;
    return `<tbody data-call="${x.v.verdict}" data-term="${esc(x.term)}" data-order="${ORDER[x.v.verdict]}" data-age="${b.wave_days ?? 0}" data-n="${b.entrants}" data-users="${lead}">` +
      `<tr class="main"><td><button type="button" class="lprowbtn" aria-expanded="false" translate="no">${esc(x.term)}</button></td><td>${call(x.v.verdict)}</td>` +
      `<td class="n">${ago(b.wave_days)}</td><td class="n hide-s">${num(b.entrants)}</td><td class="n">${num(lead)}</td></tr>` +
      `<tr class="more" hidden><td colspan="5"><p class="lpwhy">${esc(x.v.reasons)}</p>` +
      `<p class="lpfacts">${stat(x.v.status)}<span>Early score <b>${x.v.early}</b></span>${b.days_left === null ? "" : `<span>Days left <b>${num(b.days_left)}</b></span>`}</p>` +
      `<div class="lpchart">${termChart(x.days.map((d) => ({ ...d, status: x.v.status })), num, 560)}</div></td></tr></tbody>`;
  }).join("");
  const th = (key: string, label: string, cls = "") => `<th${cls ? ` class="${cls}"` : ""}><button type="button" data-sort="${key}">${label}</button></th>`;
  return `<figure class="lpdemo lptable" data-table>${SAMPLE_NOTE}` +
    `<div class="seg" role="group" aria-label="Call">` + [["", "All"], ["GO", "Build now"], ["WATCH", "Watch"], ["SKIP", "Skip"]].map(([k, l], i) => `<button type="button" data-filter="${k}" aria-pressed="${i === 0}">${l}</button>`).join("") + `</div>` +
    `<div class="lpscroll"><table><thead><tr>${th("term", "Keyword")}${th("order", "Call")}${th("age", "First extension", "n")}${th("n", "Extensions", "n hide-s")}${th("users", "Leader users", "n")}</tr></thead>${rows}</table></div>` +
    `<p class="lptablefoot">Click a row for its trend</p></figure>`;
}

/** The questions of the agent part, and what an agent with the MCP server would answer from the example keywords. */
function agentDemo(all: Sample[]): string {
  const ranked = [...all].sort((a, b) => ORDER[a.v.verdict]! - ORDER[b.v.verdict]! || b.v.score - a.v.score);
  const best = ranked[0]!, watch = all.find((x) => x.term === "reel captions offline") ?? ranked[2]!;
  const callZh: Record<string, string> = { GO: "现在做", WATCH: "观察", SKIP: "跳过" }, callEn: Record<string, string> = { GO: "Build now", WATCH: "Watch", SKIP: "Skip" };
  const why = (x: Sample, cn: boolean) => esc(cn ? (zh(x.v.reasons) ?? x.v.reasons) : x.v.reasons);
  const both = (en: string, cn: string) => `<div lang="en">${en}</div><div lang="zh-CN">${cn}</div>`;
  const top = (cn: boolean) => `<ol>` + ranked.slice(0, 3).map((x) => `<li><b>${esc(x.term)}</b> ${cn ? callZh[x.v.verdict] : callEn[x.v.verdict]}${cn ? "：" : ": "}${why(x, cn)}</li>`).join("") + `</ol>`;
  const who = watch.brief.rivals.slice(0, 2).map((r) => `${esc(r.name)} (${num(r.users)})`);
  const prompt = prototypePrompt(best.brief).split("\n").slice(0, 9).join("\n");
  const qa: [string, string, string][] = [
    ["Use nichedawn: what should I build this week? Give me the top three terms and why.", "get_week",
      both(`<p>The three best this week:</p>${top(false)}`, `<p>这周最值得做的三个：</p>${top(true)}`)],
    [`Use nichedawn to check the term "${watch.term}". Is it worth building, and who is there already?`, "get_brief",
      both(`<p><b>Watch</b>, not Build now: ${why(watch, false)}.</p><p>Already there: ${who.join(", ")}. ${left(watch.brief)} days are left before it is too old for Build now.</p>`,
        `<p><b>观察</b>，还不到现在做：${why(watch, true)}。</p><p>已经在做的：${who.join("、")}。还剩 ${left(watch.brief)} 天就超出“现在做”的期限。</p>`)],
    ["Get the nichedawn brief for the best GO term today and build a first version of the extension from its prompt.", "get_brief",
      both(`<p>The best is <b>${esc(best.term)}</b>. Its brief comes with this prompt, and I am building from it:</p>`, `<p>最好的是 <b>${esc(best.term)}</b>。它的简报带着这段提示词，我照着开始做：</p>`) + `<pre>${esc(prompt)}\n…</pre>`],
  ];
  return `<figure class="lpdemo lpask" data-pick>${SAMPLE_NOTE}<figcaption>Things to ask</figcaption><ul>` +
    qa.map(([q], i) => `<li><button type="button" data-show="${i}" aria-pressed="${i === 0}" translate="no">${esc(q)}</button></li>`).join("") + `</ul>` +
    qa.map(([, tool, a], i) => `<div class="lpans" data-panel="${i}" translate="no"${i ? " hidden" : ""}><p class="lptool"><span>MCP</span>${tool}</p>${a}</div>`).join("") + `</figure>`;
}

/**
 * The extension part's example: a website with the panel over it. The panel is the extension's own page (built into /panel/, see
 * scripts/build.ts) in a frame, on a made-up website (?sample).
 */
function panelDemo(): string {
  return `<figure class="lpdemo lpbrowser">` +
    `<p class="lpaddr" translate="no">${esc(SAMPLE_SITE)}</p>` +
    `<div class="lpsplit"><div class="lpstore" aria-hidden="true"><i></i><i></i><i></i><i></i></div>` +
    `<iframe class="lppanel" src="${PANEL_PAGE}?sample&amp;site=${SAMPLE_SITE}" title="The Nichedawn extension" loading="lazy"></iframe></div></figure>`;
}

/** t is /data/today.json; scans is days.json: every scan by its day. */
export function landingHtml(tpl: string, t: Today | null, scans: Record<string, ScanMeta> = {}): string {
  const tried = samples();
  const always: Record<string, string> = {
    checkdemo: checkDemo(tried), termdemo: tableDemo(tried), agentdemo: agentDemo(tried), paneldemo: panelDemo(),
  };
  tpl = tpl.replace(/\{\{(checkdemo|termdemo|agentdemo|paneldemo)\}\}/g, (_, k: string) => always[k]!);
  tpl = tpl.replace("{{lookouts}}", lookoutsSvg).replace("{{share}}\n", shareHead("en", ORIGIN).value);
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

/** The landing page in Chinese (/zh), from the finished English one. */
export const landingZh = (page: string): string => {
  const one = (html: string, re: RegExp) => html.replace(re, (all, a: string, t: string, b: string) => { const to = zh(t); return to === null ? all : a + to + b; });
  let out = toZh(page.replace(shareHead("en", ORIGIN).value, shareHead("zh", ORIGIN).value)).replace('<html lang="en">', '<html lang="zh-CN" class="i18n" data-lang="zh">')
    .replace(`<link rel="canonical" href="${ORIGIN}/">`, `<link rel="canonical" href="${ORIGIN}/zh">`).replace(`property="og:url" content="${ORIGIN}/"`, `property="og:url" content="${ORIGIN}/zh"`);
  for (const p of ['name="description"', 'property="og:title"', 'property="og:description"']) out = one(out, new RegExp(`(<meta ${p} content=")([^"]+)(">)`));
  return out;
};
