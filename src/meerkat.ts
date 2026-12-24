/**
 * The meerkats, drawn once for every place that shows them: the landing page, the foot of its pages, the login.
 * A small head on a long body that narrows to the shoulders, a pale belly, and two small dark paws hanging at the
 * chest. Flat shapes with no outline and nothing else on the coat. Each figure stands with its feet at 0,0 and is
 * about 47 high; `place` puts it. Strings of SVG with no DOM, because the build draws them too.
 */
export type Coat = { body: string; edge: string; belly: string };
export const COATS = {
  cream: { body: "#f2cf9c", edge: "#c99a5b", belly: "#fff3e0" },
  brown: { body: "#d99a5b", edge: "#a36a33", belly: "#f3d2a8" },
  orange: { body: "#ff7a1a", edge: "#c9540a", belly: "#ffc089" },
} satisfies Record<string, Coat>;

type Eyes = "open" | "shut" | "happy";
type Mouth = "plain" | "yawn" | "smile";
/** Where a head is turned: its tilt in degrees, and how far eyes and muzzle move across the face and down. */
type Look = { tilt?: number; x?: number; y?: number; eyes?: Eyes; mouth?: Mouth };

export const r1 = (n: number) => Math.round(n * 10) / 10;
/** A figure with its feet at x, y, `k` times its drawn size; flipped, it looks to the left. */
export const place = (x: number, y: number, k: number, flip: boolean, figure: string) => `<g transform="translate(${x} ${y}) scale(${flip ? -k : k} ${k})">${figure}</g>`;
/** The site's rounded tile: an extension. */
export const tile = (x: number, y: number, z: number, rot: number, fill = "#ff7a1a") =>
  `<rect x="${r1(x - z / 2)}" y="${r1(y - z / 2)}" width="${z}" height="${z}" rx="${r1(z * 0.22)}" fill="${fill}" transform="rotate(${rot} ${x} ${y})"/>`;

const INK = "#0b0b0b";
/** The head with its chin at x, y. */
function head(c: Coat, x: number, y: number, { tilt = 0, x: lx = 0, y: ly = 0, eyes = "open", mouth = "plain" }: Look): string {
  const dx = lx * 0.7, dy = ly * 0.7;
  const eye = (side: number) => eyes === "open"
    ? `<ellipse cx="${r1(side * 3.7 + dx)}" cy="${r1(dy - 9.4)}" rx="2.8" ry="3.3" fill="${INK}"/><circle cx="${r1(side * 3.7 + 0.65 + dx * 1.3)}" cy="${r1(dy * 1.4 - 10.3)}" r="1.05" fill="#fff"/>`
    : `<path d="M${r1(side * 3.8 + dx - 2.4)} ${r1(dy - 8.8)}q2.4 ${eyes === "shut" ? 2.6 : -2.9} 4.8 0" fill="none" stroke="${INK}" stroke-width="1.3" stroke-linecap="round"/>`;
  const yawn = mouth === "yawn", mx = r1(dx * 1.6);
  return `<g transform="translate(${x} ${y}) rotate(${tilt})"><circle cx="-8" cy="-10" r="2.4" fill="${c.edge}"/><circle cx="8" cy="-10" r="2.4" fill="${c.edge}"/>` +
    `<ellipse cx="0" cy="-8" rx="8.6" ry="8" fill="${c.body}"/>${eye(-1)}${eye(1)}` +
    `<ellipse cx="${r1(dx * 1.5)}" cy="${r1(dy - 4.2)}" rx="3.1" ry="${yawn ? 3.4 : 2.4}" fill="#fff"/><ellipse cx="${r1(dx * 1.8)}" cy="${r1(dy - (yawn ? 6.4 : 5.2))}" rx="1.25" ry=".9" fill="${INK}"/>` +
    (yawn ? `<ellipse cx="${mx}" cy="${r1(dy - 3.3)}" rx="1.8" ry="2.1" fill="#7d2410"/><ellipse cx="${mx}" cy="${r1(dy - 2.3)}" rx="1.1" ry=".8" fill="#ff9a8a"/>`
      : mouth === "smile" ? `<path d="M${r1(mx - 1.3)} ${r1(dy - 3.4)}q1.3 1.3 2.6 0" fill="none" stroke="${INK}" stroke-width=".7" stroke-linecap="round"/>` : "") + `</g>`;
}
/**
 * Body and belly up to the chin at `h`: `w` to each side at the ground, narrower at the shoulders. The neck runs on up
 * behind the head and is narrow enough to stay behind it when the head tilts, so no corner of it shows beside the chin.
 */
const body = (c: Coat, h = H, w = 8.4) => {
  const n = r1(Math.min(w * 0.6, 5));
  return `<path d="M${-w} -3C${-w} ${r1(-h * 0.58)} ${r1(-n - 1)} ${-h + 4} ${-n} ${-h - 2}V${-h - 6}H${n}V${-h - 2}C${r1(n + 1)} ${-h + 4} ${w} ${r1(-h * 0.58)} ${w} -3a${w} 3.4 0 0 1 ${-2 * w} 0z" fill="${c.body}"/>` +
    `<ellipse cx="0" cy="${r1(-h * 0.44)}" rx="${r1(w * 0.55)}" ry="${r1(h * 0.34)}" fill="${c.belly}"/>`;
};
const tail = (c: Coat, d = "M-6 -3q-13 2.6 -18 -7") => `<path d="${d}" fill="none" stroke="${c.body}" stroke-width="3.6" stroke-linecap="round"/>`;
/** A paw: one small dark shape, no arm drawn to it. */
const paw = (c: Coat, x: number, y: number, rot: number) => `<ellipse cx="${x}" cy="${y}" rx="2" ry="3.1" fill="${c.edge}" transform="rotate(${rot} ${x} ${y})"/>`;
/** An arm held away from the body: a short shape that thins to the wrist, drawn before the body, and its paw. */
const reach = (c: Coat) => `<path d="M4.6 -22.4C8.6 -22.4 11.6 -25 13 -28.8L10.2 -30.6C9.2 -28.2 7.6 -27.6 4.8 -27.8z" fill="${c.body}"/>` + paw(c, 12.3, -31, 28);
/** The same on the other side. */
const both = (one: string) => one + `<g transform="scale(-1 1)">${one}</g>`;

const H = 31;
/** A paw hanging at the chest. */
const hang = (c: Coat) => paw(c, 3, -24.2, 12);
/** Upright, paws at its chest. */
export const stand = (c: Coat, look: Look) => tail(c) + body(c) + both(hang(c)) + head(c, 0, -H, look);
/** Upright, one paw held out at what it sees. */
export const point = (c: Coat, look: Look) => tail(c) + reach(c) + body(c) + `<g transform="scale(-1 1)">${hang(c)}</g>` + head(c, 0, -H, look);
/** Sitting down with a tile in its paws. */
export const sit = (c: Coat, look: Look) => tail(c, "M-8 -3q-9 2 -12 -7") + body(c, 19, 9) + head(c, 0, -19, look) + tile(0, -9, 9.4, 8) + both(paw(c, 5.2, -8.6, 24));
/** Upright at night, a tile lit up in its paws. */
export const watch = (c: Coat, look: Look) => `<g fill="#f6e8cd"><circle cy="-21" r="24" opacity=".12"/><circle cy="-21" r="15" opacity=".16"/></g>` + tail(c) + body(c) + head(c, 0, -H, look) +
  tile(0, -21.4, 9.4, 5, "#fff6df") + both(paw(c, 5.2, -20.8, 22));
/** Just up: both arms out beside the cheeks, as far as arms this short go. */
export const stretch = (c: Coat, look: Look) => `<g transform="rotate(-3)">` + tail(c, "M6 -3q13 2.6 18 -7") + both(reach(c)) + body(c) + head(c, 0, -H, look) + `</g>`;
/** A yawn, one paw at its chest and one by its mouth. */
export const yawn = (c: Coat, look: Look) => tail(c, "M6 -3q12 2.6 16 -6") + body(c) + `<g transform="scale(-1 1)">${hang(c)}</g>` + head(c, 0, -H, look) + paw(c, 5.4, -31.6, -24);
/** Lying down asleep, its head on its paws. */
export const sleep = (c: Coat) => `<path d="M22 -5C31 -3 30 4 18 2.6" fill="none" stroke="${c.body}" stroke-width="3.6" stroke-linecap="round"/><path d="M-6 1C-9 -11 1 -17 11 -16.4C22 -16 27 -9 26 -3C25 1 22 1 18 1z" fill="${c.body}"/>` +
  head(c, -10, 0.4, { tilt: -9, x: -0.6, y: 1, eyes: "shut" }) + paw(c, -15, 0.2, -80) + paw(c, -6.4, 0.6, -98);
