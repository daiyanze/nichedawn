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
/** Drafts only, chosen with HERO=1|2|3 at build time: three other pictures for the hero, drawn after designs on recent.design. Labels are in Chinese because the drafts are looked at on /zh. */
function heroDraft(which: string, rising: Today["rising"], n: Record<string, string>): string {
  const W = 1440, H = 640;
  const sky = (x: number, y: number) => {
    const rays = Array.from({ length: 10 }, (_, i) => `<rect x="-2" y="-34" width="4" height="9" rx="2" transform="translate(${x} ${y}) rotate(${i * 36})"/>`).join("");
    return `<g class="lpday" fill="#f0a81e"><circle cx="${x}" cy="${y}" r="19"/>${rays}</g>` +
      `<g class="lpnite" fill="currentColor"><path d="M${x + 6} ${y - 22} A22 22 0 1 0 ${x + 22} ${y + 8} A17 17 0 1 1 ${x + 6} ${y - 22}Z"/></g>`;
  };
  const t = (x: number, y: number, size: number, weight: number, text: string, more = "") => `<text x="${x}" y="${y}" style="font-size:${size}px;font-weight:${weight};fill:currentColor" ${more}>${esc(text)}</text>`;
  const short = (s: string, k: number) => (s.length > k ? s.slice(0, k - 1).trimEnd() + "…" : s);
  const cats = (x: number, y: number, k = 1) => place(x, y, 1.15 * k, false, sit(cream, { tilt: -7, x: 1.2 })) + place(x + 42 * k, y, 1.45 * k, false, point(brown, { tilt: -4, x: 1.6 })) + place(x + 100 * k, y, 1.8 * k, true, stand(orange, { tilt: 3, x: 1.4 }));
  let out = "";
  if (which === "1") {
    // steps with the day's numbers on them (after X Advertising's rising blocks of figures)
    const steps: [number, string, string][] = [[330, n.gone, "今天下架"], [262, n.fresh, "今天新上架"], [190, n.ids, "个插件已读"], [112, n.hit, "个 90 天内过 1,000 用户"]];
    steps.forEach(([y, big, label], i) => {
      const x = 96 + i * 316, last = i === 3;
      out += `<rect x="${x}" y="${y}" width="300" height="${H}" rx="18" fill="currentColor" opacity="${last ? 0.92 : [0.05, 0.08, 0.12][i]}"/>` +
        `<g ${last ? 'style="color:var(--surface-1)"' : ""}>${t(x + 28, y + 86, 60, 600, big, 'letter-spacing="-1.5"')}${t(x + 28, y + 120, 16, 400, label, 'opacity=".62"')}</g>`;
    });
    rising.slice(0, 3).forEach((x, i) => {
      const sx = 130 + i * 316, sy = [262, 196, 124][i];
      out += `<g transform="translate(${sx} ${sy}) rotate(${[-12, 8, -6][i]})"><rect x="-11" y="-11" width="22" height="22" rx="4.8" fill="#ff7a1a"/></g>${t(sx + 22, sy - 1, 14, 500, short(x.name, 18))}${t(sx + 22, sy + 15, 12, 400, num(x.users) + " 用户", 'opacity=".55"')}`;
    });
    out += cats(1122, 113) + sky(980, 62);
  } else if (which === "2") {
    // the day's number as the picture itself (after Harry Atkins and dirt: type that fills the window)
    out += `<text x="720" y="470" text-anchor="middle" style="font-size:430px;font-weight:700;fill:currentColor" letter-spacing="-14" fill-opacity=".07" stroke="currentColor" stroke-opacity=".55" stroke-width="1.5">${esc(n.fresh)}</text>` +
      `<path d="M0 471.5H${W}" stroke="currentColor" stroke-width="2" opacity=".85"/>` + t(140, 506, 18, 500, "今天新上架的插件") + t(1300, 506, 14, 400, "每天早上更新", 'text-anchor="end" opacity=".55"');
    rising.slice(0, 3).forEach((x, i) => {
      const sx = [250, 600, 800][i], sy = [120, 96, 60][i];
      out += `<g transform="translate(${sx} ${sy}) rotate(${[-12, 8, 14][i]})"><rect x="-11" y="-11" width="22" height="22" rx="4.8" fill="#ff7a1a"/></g>${t(sx + 22, sy - 1, 14, 500, short(x.name, 18))}${t(sx + 22, sy + 15, 12, 400, num(x.users) + " 用户", 'opacity=".55"')}`;
    });
    out += cats(1085, 150) + sky(990, 70);
  } else {
    // real pieces of the product scattered around, each a little turned (after Shopify Design's collage of cards)
    const card = (x: number, y: number, w: number, h: number, rot: number, inner: string) => `<g transform="translate(${x} ${y}) rotate(${rot} ${w / 2} ${h / 2})"><rect width="${w}" height="${h}" rx="16" fill="var(--surface-1)" stroke="currentColor" stroke-opacity=".16"/>${inner}</g>`;
    const rise = (x: Today["rising"][number]) => `<rect x="24" y="26" width="34" height="34" rx="8" fill="#ff7a1a"/>${t(72, 40, 16, 500, short(x.name, 20))}${t(72, 60, 13, 400, num(x.users) + " 用户", 'opacity=".55"')}${t(24, 100, 13, 400, "正在起量", 'opacity=".55"')}`;
    const dot = (x: number, c: string) => `<circle cx="${x}" cy="84" r="4.5" fill="${c}"/>`;
    out += cats(1052, 318) +
      card(70, 150, 290, 124, -6, rise(rising[0])) +
      card(410, 70, 300, 122, 4, t(24, 54, 40, 600, n.go, "") + t(124, 54, 40, 600, n.watch) + t(214, 54, 40, 600, n.skip) + dot(29, "var(--go)") + t(40, 89, 13, 400, "现在做") + dot(129, "var(--watch)") + t(140, 89, 13, 400, "观察") + dot(219, "currentColor") + t(230, 89, 13, 400, "跳过")) +
      card(250, 318, 360, 190, -3, t(24, 42, 15, 500, "新关键词的走势") + `<path d="M24 150 C70 146 96 128 130 124 S190 132 222 100 S290 66 336 48" fill="none" stroke="#ff7a1a" stroke-width="2.5" stroke-linecap="round"/><path d="M24 164H336" stroke="currentColor" stroke-opacity=".16"/>`) +
      card(760, 160, 330, 150, 5, t(26, 78, 56, 600, n.ids, 'letter-spacing="-1.5"') + t(28, 112, 15, 400, "个插件已读", 'opacity=".6"')) +
      card(1110, 80, 270, 124, -5, rise(rising[1] ?? rising[0])) +
      card(1000, 318, 300, 124, 3, rise(rising[2] ?? rising[0])) +
      card(680, 380, 250, 130, -4, t(24, 68, 48, 600, n.fresh, 'letter-spacing="-1"') + t(26, 100, 14, 400, "今天新上架", 'opacity=".6"')) +
      sky(680, 44);
  }
  if (which === "4") {
    // the store as a shelf of spines, the ones taking off in orange with their names (after Stripe Press Shelf)
    out = "";
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const base = 540; let x = -20, k = 0; const hot = [3, 9, 15, 22, 28, 34];
    for (let i = 0; x < W + 20; i++) {
      if (x > 640 && x < 800 && !k) { k = 1; out += cats(668, base, 1.25); x = 850; continue; }
      const w = r1(30 + rnd() * 34), h = r1(170 + rnd() * 190), j = hot.indexOf(i), it = j >= 0 ? rising[j % rising.length] : undefined;
      const lean = !it && rnd() < 0.1 ? r1(4 + rnd() * 5) : 0;
      out += `<g transform="rotate(${lean} ${x + w} ${base})"><rect x="${r1(x)}" y="${r1(base - h)}" width="${w}" height="${h}" rx="5" fill="${it ? "#ff7a1a" : "currentColor"}" ${it ? "" : `opacity="${r1(0.07 + rnd() * 0.3)}"`}/>` +
        (it ? `<text transform="translate(${r1(x + w / 2 + 5)} ${base - 18}) rotate(-90)" style="font-size:15px;font-weight:600;fill:#1a0d00">${esc(short(it.name, Math.floor((h - 40) / 9)))}</text>` : `<rect x="${r1(x + 7)}" y="${r1(base - h + 16)}" width="${r1(w - 14)}" height="3" rx="1.5" fill="var(--surface-1)" opacity=".5"/>`) + `</g>`;
      x += w + 5 + lean * 3;
    }
    out += `<path d="M0 ${base + 4}H${W}" stroke="currentColor" stroke-width="8"/>` + sky(1000, 110);
  } else if (which === "5") {
    // a hairline dial of the day: the sun (or the moon) travels the arc, what is taking off sits on it (after Animated Clock and Black Hole Minimalist Series)
    out = "";
    const cx = 720, cy = 560, R = 410, at = (deg: number, r = R): [number, number] => [r1(cx + r * Math.cos((deg * Math.PI) / 180)), r1(cy - r * Math.sin((deg * Math.PI) / 180))];
    for (const [r, o] of [[R, 0.9], [R + 190, 0.22], [R + 380, 0.12], [R - 150, 0.22]] as const) out += `<path d="M${cx - r} ${cy}A${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none" stroke="currentColor" stroke-opacity="${o}" stroke-width="1.5"/>`;
    for (let d = 0; d <= 180; d += 3) { const big = d % 15 === 0, [x1, y1] = at(d, R - (big ? 18 : 8)), [x2, y2] = at(d); out += `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="currentColor" stroke-opacity="${big ? 0.9 : 0.4}" stroke-width="1.5"/>`; }
    ["18", "15", "12", "9", "6"].forEach((h, i) => { const [x, y] = at(30 * i + 30, R - 40); out += t(x, y + 6, 18, 500, h, 'text-anchor="middle" opacity=".7"'); });
    out += `<path d="M0 ${cy}H${W}" stroke="currentColor" stroke-width="2"/>`;
    rising.slice(0, 3).forEach((x, i) => { const [sx, sy] = at([150, 112, 30][i], R + [60, 70, 60][i]); out += `<g transform="translate(${sx} ${sy}) rotate(${[-12, 8, 14][i]})"><rect x="-11" y="-11" width="22" height="22" rx="4.8" fill="#ff7a1a"/></g>${t(sx + 22, sy - 1, 14, 500, short(x.name, 18))}${t(sx + 22, sy + 15, 12, 400, num(x.users) + " 用户", 'opacity=".55"')}`; });
    const [hx, hy] = at(62);
    out += `<path d="M${cx} ${cy}L${hx} ${hy}" stroke="#ff7a1a" stroke-width="2"/><circle cx="${cx}" cy="${cy}" r="5" fill="currentColor"/>` + sky(hx, hy) + cats(650, cy, 1.1) + t(cx - R, cy + 30, 14, 400, "每天早上 7:30 扫描整个商店", 'opacity=".6"');
  } else if (which === "6") {
    // what is taking off hangs on a line as tags, the lookouts read them from below (after Project Tracker Carousel)
    out = `<path d="M-20 40 Q720 130 1460 40" fill="none" stroke="currentColor" stroke-width="2.5"/>`;
    const lineY = (x: number) => { const u = (x + 20) / 1480; return 40 + 2 * u * (1 - u) * 90; };
    [[150, 120, -5], [420, 60, 4], [690, 150, -3], [960, 70, 6], [1210, 130, -4]].forEach(([x, drop, rot], i) => {
      const it = rising[i % rising.length], y0 = lineY(x), w = 232, h = 150;
      out += `<g transform="rotate(${rot} ${x} ${r1(y0)})"><path d="M${x} ${r1(y0)}V${r1(y0 + drop + 18)}" stroke="currentColor" stroke-opacity=".6" stroke-width="1.5"/>` +
        `<g transform="translate(${x - w / 2} ${r1(y0 + drop)})"><path d="M22 0H${w - 22}L${w} 22V${h - 14}a14 14 0 0 1-14 14H14a14 14 0 0 1-14-14V22Z" fill="var(--surface-1)" stroke="currentColor" stroke-opacity=".3" stroke-width="1.5"/><circle cx="${w / 2}" cy="18" r="6" fill="none" stroke="currentColor" stroke-opacity=".5" stroke-width="1.5"/>` +
        `<rect x="22" y="44" width="34" height="34" rx="8" fill="#ff7a1a"/>${t(68, 58, 16, 600, short(it.name, 15))}${t(68, 78, 13, 400, "正在起量", 'opacity=".6"')}${t(22, 124, 30, 600, num(it.users), 'letter-spacing="-.5"')}${t(w - 22, 124, 13, 400, "用户", 'text-anchor="end" opacity=".6"')}</g></g>`;
    });
    out += `<path d="M0 560H${W}" stroke="currentColor" stroke-width="2"/>` + cats(650, 560, 1.3) + sky(1085, 330);
  }
  if (+which >= 7) {
    // whole scenes with the lookouts as the leads, flat shapes only (after December Habits Illustrations and Lucky Air Balloon Brand Identity)
    const sq = (x: number, y: number, size: number, rot: number) => `<rect x="${-size / 2}" y="${-size / 2}" width="${size}" height="${size}" rx="${r1(size * 0.22)}" fill="#ff7a1a" transform="translate(${x} ${y}) rotate(${rot})"/>`;
    const cloud = (x: number, y: number, k: number) => `<g transform="translate(${x} ${y}) scale(${k})"><rect x="0" y="14" width="150" height="30" rx="15"/><rect x="28" y="0" width="70" height="40" rx="20"/></g>`;
    const clouds = (list: [number, number, number][]) => `<g class="lpday" fill="currentColor" opacity=".09">${list.map((c) => cloud(...c)).join("")}</g>`;
    const stars = (n: number, top: number, bottom: number) => { let sd = 11; const rn = () => ((sd = (sd * 16807) % 2147483647) / 2147483647); return `<g class="lpnite" fill="currentColor">${Array.from({ length: n }, () => `<rect x="${r1(rn() * W)}" y="${r1(top + rn() * (bottom - top))}" width="4" height="4" rx="1" opacity="${r1(0.25 + rn() * 0.6)}"/>`).join("")}</g>`; };
    const land = (d: string, o: number) => `<path d="${d}" fill="currentColor" opacity="${o}"/>`;
    const cover = (d: string) => `<path d="${d}" fill="var(--surface-1)"/>`;
    out = "";
    if (which === "7") {
      // a garden: what takes off comes up out of the ground, the lookouts tend it
      out += clouds([[180, 90, 1.2], [860, 150, 0.9], [1180, 60, 1.1]]) + stars(40, 10, 330) + sky(1010, 96);
      out += land("M0 452 Q300 372 640 430 T1440 388 V720 H0Z", 0.07);
      const front = "M0 532 Q380 486 760 520 T1440 506 V720 H0Z";
      const stems: [number, number, number, number][] = [[150, 110, 30, -10], [330, 230, 44, 8], [470, 70, 24, 14], [585, 330, 54, -6], [980, 180, 40, 10], [1115, 280, 48, -12], [1290, 120, 32, 6]];
      for (const [x, h, size, rot] of stems) {
        const by = 522, bend = rot * 1.6;
        out += `<path d="M${x} ${by} Q${x + bend} ${by - h / 2} ${x} ${by - h}" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>` +
          `<path d="M${x + bend / 2} ${by - h * 0.45} q${size * 0.7} ${-size * 0.5} ${size * 0.95} ${-size * 0.1} q${-size * 0.5} ${size * 0.5} ${-size * 0.95} ${size * 0.1}Z" fill="currentColor" opacity=".75"/>` +
          (h > 100 ? `<path d="M${x + bend / 3} ${by - h * 0.25} q${-size * 0.7} ${-size * 0.5} ${-size * 0.95} ${-size * 0.1} q${size * 0.5} ${size * 0.5} ${size * 0.95} ${size * 0.1}Z" fill="currentColor" opacity=".75"/>` : "") + sq(x, by - h - size / 2 + 4, size, rot);
      }
      out += cover(front) + land(front, 0.16);
      out += `<ellipse cx="830" cy="548" rx="70" ry="16" fill="currentColor" opacity=".55"/>`;
      out += place(650, 528, 2.0, false, sit(cream, { tilt: -7, x: 1.2 })) + place(722, 526, 2.5, false, point(brown, { tilt: -4, x: 1.6 })) + place(852, 532, 3.0, true, stand(orange, { tilt: 3, x: 1.4 }));
    } else if (which === "8") {
      // balloons: what takes off leaves the ground, the lookouts hold the last rope
      out += clouds([[120, 210, 1.3], [520, 70, 1.0], [1150, 250, 1.2]]) + stars(40, 10, 360) + sky(1080, 300);
      const balloon = (x: number, y: number, size: number, rot: number) => { const b = size * 0.24; return `<g transform="translate(${x} ${y}) rotate(${rot})"><path d="M${-size * 0.34} ${size * 0.5}L${-b / 2} ${size * 0.92}M${size * 0.34} ${size * 0.5}L${b / 2} ${size * 0.92}" stroke="currentColor" stroke-width="1.6"/>${sq(0, 0, size, 0)}<rect x="${-size * 0.5}" y="${-size * 0.08}" width="${size}" height="${size * 0.16}" fill="#1a0d00" opacity=".16"/><rect x="${-b / 2}" y="${size * 0.92}" width="${b}" height="${b * 0.8}" rx="2" fill="currentColor"/></g>`; };
      out += balloon(360, 150, 132, -5) + balloon(610, 320, 62, 4) + balloon(905, 96, 96, 6) + balloon(1220, 150, 54, -4) + balloon(150, 330, 44, 5) + balloon(1060, 420, 34, -3);
      out += land("M0 500 Q260 430 560 476 T1440 440 V720 H0Z", 0.07);
      const hill = "M0 600 Q360 560 560 520 Q720 486 900 524 Q1160 580 1440 560 V720 H0Z";
      out += `<path d="M770 430 L778 318" stroke="currentColor" stroke-width="1.8"/>` + `<g transform="translate(0 0)">${balloon(782, 250, 108, 3)}</g>`;
      out += cover(hill) + land(hill, 0.16);
      out += place(612, 520, 2.0, false, sit(cream, { tilt: -7, x: 1.2 })) + place(690, 508, 2.5, false, point(brown, { tilt: -4, x: 1.6 })) + place(800, 510, 3.0, true, stand(orange, { tilt: 3, x: 1.4 }));
    } else {
      // stargazing: the lookouts on a ridge with a telescope, what takes off is a constellation climbing the sky
      out += clouds([[160, 300, 1.2], [1180, 330, 1.0]]) + stars(70, 10, 400) + sky(420, 120);
      const pts: [number, number, number][] = [[560, 300, 20], [690, 250, 26], [800, 270, 22], [930, 170, 32], [1060, 120, 26], [1160, 44, 38]];
      out += `<path d="M${pts.map((p) => `${p[0]} ${p[1]}`).join("L")}" fill="none" stroke="currentColor" stroke-opacity=".5" stroke-width="1.5" stroke-dasharray="2 7" stroke-linecap="round"/>` + pts.map((p, i) => sq(p[0], p[1], p[2], [8, -10, 14, -6, 10, -12][i])).join("");
      out += land("M0 470 Q200 420 420 452 T900 430 T1440 410 V720 H0Z", 0.07);
      const ridge = "M0 720 V590 Q250 560 470 500 Q640 452 800 486 Q1100 550 1440 520 V720Z";
      out += cover(ridge) + land(ridge, 0.9);
      out += `<g stroke="currentColor" stroke-width="5" stroke-linecap="round"><path d="M560 478L540 400M560 478L590 400M562 400L566 474"/></g><g transform="translate(566 396) rotate(-38)"><rect x="-58" y="-13" width="130" height="26" rx="6" fill="currentColor"/><rect x="66" y="-17" width="30" height="34" rx="6" fill="currentColor"/><rect x="-78" y="-8" width="24" height="16" rx="4" fill="currentColor"/><rect x="10" y="-13" width="10" height="26" fill="var(--surface-1)" opacity=".5"/></g>`;
      out += place(404, 506, 2.5, false, point(brown, { tilt: -4, x: 1.6 })) + place(626, 476, 2.0, false, sit(cream, { tilt: -7, x: 1.2 })) + place(700, 474, 3.0, true, stand(orange, { tilt: 3, x: 1.4 }));
    }
  }
  if (which === "J" || which === "K" || which === "L") {
    // large tiles that say what an extension is for, one orange lead (Grant, 26 December: the point must stand out, tiles should show what extensions do)
    const ICON: Record<string, string> = {
      shield: `<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/>`, shot: `<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>`, tabs: `<path d="M3 8h18v11H3zM3 8V5h7l2 3"/>`,
      key: `<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>`, moon: `<path d="M19 14A8 8 0 1 1 10 5a6 6 0 0 0 9 9z"/>`, down: `<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>`,
      find: `<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>`, pen: `<path d="M4 20l1-5L16 4l4 4L9 19z"/>`, clock: `<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>`,
      tag: `<path d="M3 12V4h8l10 10-8 8z"/><circle cx="8" cy="8" r="1.2"/>`, play: `<path d="M7 4l13 8-13 8z"/>`, lang: `<path d="M4 6h9M8.5 4v2M11 6c-1 4-3.5 6.5-7 8M6 9c1 2.5 3 4 6 5M13 20l4-10 4 10M14.5 17h5"/>`,
      sound: `<path d="M4 10v4h4l5 4V6L8 10zM17 9a4 4 0 0 1 0 6"/>`, mail: `<path d="M3 6h18v12H3zM3 7l9 7 9-7"/>`, up: `<path d="M4 17l6-6 4 4 6-8M15 7h5v5"/>`,
    };
    const WORD: Record<string, string> = { shield: "拦广告", shot: "截图", tabs: "整理标签页", key: "密码", moon: "深色模式", down: "下载", find: "搜索", pen: "写作", clock: "计时", tag: "比价", play: "视频", lang: "翻译", sound: "音量", mail: "邮件" };
    const kinds = Object.keys(WORD);
    const tile = (x: number, y: number, size: number, rot: number, kind: string, tone: number | "hot", word = false) => {
      const hot = tone === "hot", dark = !hot && tone > 0.5, ink = hot ? "#1a0d00" : dark ? "var(--surface-1)" : "currentColor", k = (size * (word ? 0.36 : 0.46)) / 24;
      return `<g transform="translate(${x} ${y}) rotate(${rot})"><rect x="${-size / 2}" y="${-size / 2}" width="${size}" height="${size}" rx="${r1(size * 0.22)}" fill="${hot ? "#ff7a1a" : "currentColor"}" ${hot ? "" : `opacity="${tone}"`}/>` +
        `<g transform="translate(${r1(-12 * k)} ${r1(-12 * k - (word ? size * 0.1 : 0))}) scale(${r1(k)})" fill="none" stroke="${ink}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" ${hot || dark ? "" : 'opacity=".75"'}>${ICON[kind]}</g>` +
        (word ? `<text y="${r1(size * 0.34)}" text-anchor="middle" style="font-size:${r1(size * 0.115)}px;font-weight:500;fill:${ink}" ${hot || dark ? "" : 'opacity=".75"'}>${esc(hot ? "正在起量" : WORD[kind])}</text>` : "") + `</g>`;
    };
    const tones = [0.08, 0.14, 0.92, 0.1, 0.2, 0.08, 0.14, 0.92, 0.1, 0.16, 0.08, 0.2, 0.12, 0.92];
    const lead = rising[0];
    const label = (x: number, y: number) => t(x, y, 22, 600, short(lead.name, 22)) + t(x, y + 26, 16, 400, num(lead.users) + " 用户，正在起量", 'opacity=".6"');
    out = "";
    if (which === "J") {
      // a row of uses on the ground, one has lifted out of its place
      const size = 116, gap = 132, base = 540 - size / 2;
      for (let i = -1; i < 12; i++) { const x = 60 + i * gap; if (i === 5) { out += `<rect x="${x - size / 2}" y="${base - size / 2}" width="${size}" height="${size}" rx="${r1(size * 0.22)}" fill="none" stroke="currentColor" stroke-opacity=".4" stroke-width="1.5" stroke-dasharray="5 7"/>`; continue; } out += tile(x, base, size, 0, kinds[(i + 14) % 14], tones[(i + 14) % 14]); }
      out += `<path d="M720 ${base - 70}V330" stroke="currentColor" stroke-opacity=".4" stroke-width="1.5" stroke-dasharray="2 8" stroke-linecap="round"/>` + tile(720, 200, 200, -7, "up", "hot") + label(850, 190);
      out += `<path d="M0 541H${W}" stroke="currentColor" stroke-width="2"/>` + place(520, 540 - size, 1.5, false, point(brown, { tilt: -4, x: 1.6 })) + place(862, 540 - size, 1.9, true, stand(orange, { tilt: 3, x: 1.4 })) + place(410, 540 - size, 1.2, false, sit(cream, { tilt: -7, x: 1.2 })) + sky(1090, 80);
    } else if (which === "K") {
      // the planet kept, but made of few large tiles that each say a use; the lead floats above it
      const cx = 720, cy = 1700, n = [0, 1, 2];
      for (const ring of n) { const R = 1290 - ring * 124, size = 108, step = (size + 14) / R; for (let i = -9; i <= 9; i++) { const ang = (i + (ring % 2) / 2) * step, x = r1(cx + R * Math.sin(ang)), y = r1(cy - R * Math.cos(ang)); const j = (i + 9 + ring * 5) % 14; if (ring === 0 && i === 0) continue; out += tile(x, y, size, r1((ang * 180) / Math.PI), kinds[j], ring ? r1(tones[j] > 0.5 ? 0.3 / ring : tones[j] / (ring + 0.4)) : tones[j]); } }
      out += tile(720, 210, 190, 6, "up", "hot") + label(846, 200) + `<path d="M720 322V352" stroke="currentColor" stroke-opacity=".4" stroke-width="1.5" stroke-dasharray="2 8" stroke-linecap="round"/>`;
      out += place(560, 366, 1.5, false, point(brown, { tilt: -4, x: 1.6 })) + place(826, 364, 1.9, true, stand(orange, { tilt: 3, x: 1.4 })) + place(470, 374, 1.2, false, sit(cream, { tilt: -7, x: 1.2 })) + sky(1090, 80);
    } else {
      // a wall of uses with their names, read like a shelf of tools; the lead is the one in colour
      const size = 150, gap = 168;
      for (let row = 0; row < 2; row++) for (let i = -1; i < 10; i++) { const x = 48 + i * gap + row * 84, y = 250 + row * gap, j = (i + 1 + row * 6) % 14; if (row === 0 && i === 4) { out += tile(x, y - 26, size + 34, -5, "up", "hot", true); continue; } out += tile(x, y, size, 0, kinds[j], tones[(j + row * 3) % 14], true); }
      out += label(48 + 4 * gap - 92, 96) + place(48 + 2 * gap - 50, 250 - size / 2, 1.6, false, point(brown, { tilt: -4, x: 1.6 })) + place(48 + 6 * gap - 40, 250 - size / 2, 2.0, true, stand(orange, { tilt: 3, x: 1.4 })) + sky(1100, 100);
    }
  }
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMin slice" role="img" aria-label="Draft"><g transform="translate(0 ${+which > 3 || which > "9" ? -56 : 0})">${out}</g></svg>`;
}

/** Seconds for the light to cross the world once; landing.css has the same number. */
const WAVE = 10;
export function dawnSvg(rising: Today["rising"]): string {
  let seed = 97;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const W = 1440, H = 640, cx = W / 2, cy = 1500, R = 1360, pitch = 25;
  /** The ground under x: how high the edge is there, and how far it leans. */
  const edge = (x: number) => ({ y: cy - Math.sqrt(R * R - (x - cx) ** 2), lean: (Math.asin((x - cx) / R) * 180) / Math.PI });
  let tiles = "", depth = 0;
  // large tiles laid close, so the world reads as one surface and not as a swarm of dots
  const P = 44, T = 36;
  for (let ring = 0; ring < 10; ring++) {
    // near the edge the rings are seen from the side, so they are thin
    const flat = Math.min(1, 0.36 + ring * 0.11), tall = r1(T * flat), r = R - depth - tall / 2 - 1;
    depth += tall + 3;
    const step = P / r, from = -Math.asin(Math.min(1, (cx + P) / r)), n = Math.ceil((-2 * from) / step);
    for (let i = 0; i <= n; i++) {
      const a = from + i * step + (ring % 2 ? step / 2 : 0), x = cx + r * Math.sin(a), y = cy - r * Math.cos(a);
      const roll = rnd();
      if (y > H + 30 || x < -P || x > W + P) continue;
      // day comes over the edge from the middle of the picture: bright there, dark below and far to the sides
      const light = Math.exp(-(R - r) / 150) * Math.exp(-((x - cx) ** 2) / (2 * 560 ** 2));
      const fade = Math.max(0, Math.min(1, (H - 24 - y) / 240));
      const op = r1(fade * Math.min(1, (0.05 + 0.1 * roll) * Math.max(0, 1 - (R - r) / 340) + light * (0.45 + 0.55 * roll)) * 100) / 100;
      if (op < 0.02) continue;
      // the light drifts: every tile brightens and settles in turn, by where it lies across the picture and how deep, so a band of light crosses the world from the left
      const turn = r1(WAVE * (x / W - (R - r) / 700 - roll * 0.05) - 2 * WAVE);
      // and about one tile in three keeps a pace of its own, as in the first drawing, only slower
      const own = rnd() < 0.3 && op > 0.2 ? ` class="tw" style="--d:${r1(3.2 + rnd() * 4.2)}s;--o:${r1(-rnd() * 7)}s"` : ` style="animation-delay:${turn}s"`;
      tiles += `<rect fill-opacity="${op}"${own} x="${r1(-(P - 3) / 2)}" y="${r1(-tall / 2)}" width="${P - 3}" height="${tall}" rx="${r1(Math.min(5, tall / 3.4))}" transform="translate(${r1(x)} ${r1(y)}) rotate(${r1((a * 180) / Math.PI)})"/>`;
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
  const lx = 1078, ly = 50;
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
    dawn: process.env.HERO ? heroDraft(process.env.HERO, t.rising, { ids: num(scan.ids ?? 0), fresh: num(scan.new ?? 0), gone: num(scan.gone ?? 0), hit: num(t.hit), go: num(scan.go ?? 0), watch: num(scan.watch ?? 0), skip: num(scan.skip ?? 0) }) : dawnSvg(t.rising), top: esc(scan.top ?? ""), checked: num(scan.checked ?? 0),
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
