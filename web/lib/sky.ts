/**
 * The sky behind the login: a sun (at night a moon) built of the site's tiles, dunes, and three meerkats. By day they
 * are just waking up; at night two are asleep and one keeps watch. The light theme shows the day, the dark one the night.
 * Strings of SVG with no DOM. It is decoration and says nothing to a screen reader.
 */
import { COATS, place, r1, sleep, stretch, watch, yawn } from "../../src/meerkat";

/** The greeting over the login, by the visitor's own clock whichever theme is on. */
export const greeting = (hour: number) =>
  hour < 6 || hour >= 18 ? "Good evening, today's store is still lit" : hour < 12 ? "Good morning, today's store has been read" : "Good afternoon, today's store has been read";

const DAY = { rings: ["#ffe1c4", "#ffcfa3", "#ffb97c", "#ffa055"], sun: "#ff7a1a", dunes: ["#a8501c", "#6e3112", "#2b1308"] };
const NIGHT = { rings: ["#111831", "#182142", "#212c56", "#2d3a6e"], sun: "#f6e8cd", dunes: ["#1a2140", "#10152b", "#070914"] };

/** Always the same numbers, so the picture is the same at every visit. */
const fixed = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
type Tile = [x: number, y: number, size: number, shade: number];
/** Rounded tiles gathered into a few paths by shade, so hundreds of them cost nine nodes. */
function tiles(list: Tile[], fill: string): string {
  const by = new Map<number, string>();
  for (const [x, y, z, shade] of list) {
    const q = Math.max(1, Math.min(9, Math.round(shade * 9))), a = r1(z * 0.22), s = r1(z - 2 * a);
    by.set(q, (by.get(q) ?? "") + `M${r1(x - z / 2 + a)} ${r1(y - z / 2)}h${s}a${a} ${a} 0 0 1 ${a} ${a}v${s}a${a} ${a} 0 0 1 -${a} ${a}h-${s}a${a} ${a} 0 0 1 -${a} -${a}v-${s}a${a} ${a} 0 0 1 ${a} -${a}z`);
  }
  return [...by].map(([q, d]) => `<path d="${d}" opacity="${r1(q / 9)}"${q % 3 ? "" : ` class="tw" style="--d:${3 + q / 3}s;--o:${-q}s"`}/>`).join("").replace(/^(.+)$/, `<g fill="${fill}">$1</g>`);
}
/** Rings of light, stars at night, and the sun at cx, cy, `k` times its size on a wide screen. */
function light(night: boolean, w: number, h: number, cx: number, cy: number, k: number, dark: (x: number, y: number) => boolean): string {
  const { rings, sun } = night ? NIGHT : DAY, R = 124 * k, step = 21 * k;
  const stars: Tile[] = [], disc: Tile[] = [], far = fixed(31), near = fixed(5);
  if (night) for (let i = 0; i < 70 * k + 10; i++) {
    const x = far() * w, y = far() * h;
    if (Math.hypot(x - cx, y - cy) > 160 * k && !dark(x, y)) stars.push([x, y, 3 + far() * 5, 0.3 + far() * 0.7]);
  }
  for (let y = cy - R + step / 2; y < cy + R; y += step) for (let x = cx - R + step / 2; x < cx + R; x += step) if (Math.hypot(x - cx, y - cy) < R) disc.push([x, y, 17.5 * k, 0.72 + near() * 0.3]);
  return [640, 480, 335, 215].map((r, i) => `<circle cx="${cx}" cy="${cy}" r="${r1(r * k)}" fill="${rings[i]}"/>`).join("") + tiles(stars, sun) + tiles(disc, sun);
}
/** The three on the middle dune: where the small, the middle and the big one stand, and how big. */
function cast(night: boolean, [a, b, c]: [number, number, number][]): string {
  const { cream, brown, orange } = COATS;
  return night
    ? place(...a, false, sleep(brown)) + place(...b, false, sleep(cream)) + place(...c, true, watch(orange, { tilt: 4, x: 1.6, y: 1 }))
    : place(...a, false, sleep(cream)) + place(...b, false, yawn(brown, { tilt: -8, x: 0.8, y: -1, eyes: "shut", mouth: "yawn" })) + place(...c, false, stretch(orange, { tilt: 7, x: 0.6, y: -1, eyes: "happy", mouth: "smile" }));
}
const dunes = (night: boolean, [back, mid, front]: string[], cats: string) => {
  const fill = (night ? NIGHT : DAY).dunes;
  return `<path d="${back}" fill="${fill[0]}"/><path d="${mid}" fill="${fill[1]}"/>${cats}<path d="${front}" fill="${fill[2]}"/>`;
};
const svg = (cls: string, w: number, h: number, fit: string, inner: string) => `<svg class="lgart ${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="${fit}" aria-hidden="true">${inner}</svg>`;

/** One picture for a wide window. On a phone the sun keeps to the top and the dunes to the foot, however long the form between them is; a small window takes that sun and the wide dunes. */
const scene = (night: boolean): string =>
  svg("lgwide", 1196, 884, "xMaxYMax slice", `<g class="lglight">${light(night, 1196, 620, 842, 440, 1, (x, y) => x < 470 && y > 60)}</g>` +
    dunes(night, ["M0 742C180 690 340 640 560 676C760 708 900 620 1196 610V884H0z", "M0 790C240 770 380 720 620 746C820 766 980 716 1196 690V884H0z", "M0 850C300 800 560 840 780 822C960 808 1080 820 1196 800V884H0z"],
      cast(night, night ? [[712, 768, 3.5], [862, 778, 2.5], [1024, 744, 4.4]] : [[672, 766, 2.7], [818, 762, 3.6], [1012, 744, 4.6]]))) +
  svg("lghigh", 390, 420, "xMaxYMin slice", light(night, 390, 420, 304, 104, 0.52, (x, y) => x < 220 || y > 190)) +
  svg("lglow", 390, 230, "xMidYMax slice", dunes(night, ["M0 102C110 76 220 86 390 54V230H0z", "M0 134C130 112 250 130 390 102V230H0z", "M0 198C130 178 260 192 390 176V230H0z"],
    cast(night, night ? [[66, 140, 2.1], [166, 150, 1.6], [306, 132, 2.4]] : [[58, 144, 1.7], [164, 140, 2.1], [304, 132, 2.4]])));
/** Day and night, both in the page: app.css shows the one of the theme, so the theme button changes it at once. */
export const skyArt = (): string => `<div class="lgday">${scene(false)}</div><div class="lgnight">${scene(true)}</div>`;
