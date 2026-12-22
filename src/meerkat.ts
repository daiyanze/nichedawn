/**
 * The meerkats, drawn once for every place that shows them: the landing page, the foot of its pages, the login.
 * Always the icon's face. Arms are short and thin out towards the wrist, and end in a paw of its own with two toe
 * lines, never a line of one width. Each figure stands with its feet at 0,0 and is about 50 high; `place` puts it.
 * Strings of SVG with no DOM, because the build draws them too.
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
/** The icon's head with its chin at x, y. */
function head(c: Coat, x: number, y: number, { tilt = 0, x: dx = 0, y: dy = 0, eyes = "open", mouth = "plain" }: Look): string {
  const eye = (side: number) => eyes === "open"
    ? `<ellipse cx="${r1(side * 5.2 + dx)}" cy="${r1(dy - 14)}" rx="4" ry="4.8" fill="${INK}"/><circle cx="${r1(side * 5.2 + 0.8 + dx * 1.3)}" cy="${r1(dy * 1.4 - 15)}" r="1.5" fill="#fff"/>`
    : `<path d="M${r1(side * 5.4 + dx - 3.4)} ${r1(dy - 13)}q3.4 ${eyes === "shut" ? 3.6 : -4} 6.8 0" fill="none" stroke="${INK}" stroke-width="1.7" stroke-linecap="round"/>`;
  const yawn = mouth === "yawn", mx = r1(dx * 1.6);
  return `<g transform="translate(${x} ${y}) rotate(${tilt})"><circle cx="-12" cy="-16" r="3.2" fill="${c.edge}"/><circle cx="12" cy="-16" r="3.2" fill="${c.edge}"/>` +
    `<path d="M-12.5 -5V-14a12.5 12.5 0 0 1 25 0V-5a12.5 8 0 0 1 -25 0z" fill="${c.body}"/>${eye(-1)}${eye(1)}` +
    `<ellipse cx="${r1(dx * 1.5)}" cy="${r1(dy - 6)}" rx="4.6" ry="${yawn ? 4.8 : 3.6}" fill="#fff"/><ellipse cx="${r1(dx * 1.8)}" cy="${r1(dy - (yawn ? 9 : 7.4))}" rx="1.8" ry="1.3" fill="${INK}"/>` +
    (yawn ? `<ellipse cx="${mx}" cy="${r1(dy - 4.7)}" rx="2.5" ry="2.9" fill="#7d2410"/><ellipse cx="${mx}" cy="${r1(dy - 3.3)}" rx="1.6" ry="1.1" fill="#ff9a8a"/>`
      : mouth === "smile" ? `<path d="M${r1(mx - 1.8)} ${r1(dy - 5)}q1.8 1.8 3.6 0" fill="none" stroke="${INK}" stroke-width=".9" stroke-linecap="round"/>` : "") + `</g>`;
}
/** Feet, body and belly up to the chin at `h`, `w` to each side. */
const body = (c: Coat, h = 23, w = 8.6) =>
  `<ellipse cx="-5.5" cy="-1.4" rx="5" ry="2.6" fill="${c.body}"/><ellipse cx="5.5" cy="-1.4" rx="5" ry="2.6" fill="${c.body}"/>` +
  `<path d="M${-w} -2V${-h - 4}H${w}V-2a${w} 3 0 0 1 ${-2 * w} 0z" fill="${c.body}"/><ellipse cx="0" cy="${r1(-h * 0.45)}" rx="${r1(w * 0.58)}" ry="${r1(h * 0.4)}" fill="${c.belly}"/>`;
const tail = (c: Coat, d = "M-8 -3q-16 3 -22 -8") => `<path d="${d}" fill="none" stroke="${c.body}" stroke-width="3.4" stroke-linecap="round"/>`;
const paw = (c: Coat, x: number, y: number, rot: number, z = 1) =>
  `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${z})"><ellipse rx="3.7" ry="4" fill="${c.body}" stroke="${c.edge}" stroke-width=".7"/><path d="M-1.2 -3.7V-1.9M1.2 -3.7V-1.9" stroke="${c.edge}" stroke-width=".7" stroke-linecap="round"/></g>`;
/** An arm: a filled shape, wide at the shoulder. Lined where it lies on the body, plain where it stands clear of it. */
const arm = (c: Coat, d: string, line = true) => `<path d="${d}" fill="${c.body}"${line ? ` stroke="${c.edge}" stroke-width=".7" stroke-linejoin="round"` : ""}/>`;
/** The same on the other side. */
const both = (one: string) => one + `<g transform="scale(-1 1)">${one}</g>`;

const H = 23, folded = "M8.6 -18.6C11 -15.4 10 -11.6 6.4 -10.4L4.4 -13.4C6 -14.2 6.2 -15.4 5.6 -16.8";
/** Upright, paws at its chest. */
export const stand = (c: Coat, look: Look) => tail(c) + body(c) + head(c, 0, -H, look) + both(arm(c, folded) + paw(c, 4.4, -12.2, -52, 0.9));
/** Upright, one paw held out at what it sees. */
export const point = (c: Coat, look: Look) => tail(c) + arm(c, "M5 -11.6C10.6 -11.4 14.6 -14 16.8 -17.6L13.8 -21C12 -19 9.6 -18.6 5 -19z", false) + paw(c, 16.6, -20.4, 48) +
  body(c) + head(c, 0, -H, look) + `<g transform="scale(-1 1)">${arm(c, folded) + paw(c, 4.4, -12.2, -52, 0.9)}</g>`;
/** Sitting down with a tile in its paws. */
export const sit = (c: Coat, look: Look) => tail(c, "M-9 -3q-10 2 -13 -7") + body(c, 14, 10.5) + head(c, 0, -14, look) + tile(0, -8.4, 10.4, 8) +
  both(arm(c, "M10.3 -11.6C12.6 -8.4 11.4 -4.8 8 -4.4L6 -7.4C7.6 -8 7.9 -9 7.4 -10.2") + paw(c, 6.2, -6.4, -58, 0.9));
/** Upright at night, a tile lit up in its paws. */
export const watch = (c: Coat, look: Look) => `<g fill="#f6e8cd"><circle cy="-10" r="26" opacity=".12"/><circle cy="-10" r="17" opacity=".16"/></g>` + tail(c) + body(c) + head(c, 0, -H, look) + tile(0, -10, 11.5, 5, "#fff6df") +
  both(arm(c, "M8.6 -17.8C11.4 -14.4 11 -9.4 7.8 -7.4L5.4 -10.4C7 -11.6 6.8 -13.6 5.6 -15.6") + paw(c, 6, -8.8, -56, 0.9));
/** Just up: both arms out beside the cheeks, as far as arms this short go. */
export const stretch = (c: Coat, look: Look) => `<g transform="rotate(-3)">` + tail(c, "M8 -3q16 3 22 -8") +
  both(arm(c, "M5 -11.4C11 -11.6 16.4 -15.6 18.9 -21.6L14.6 -23.8C12.8 -20 10 -18.8 5 -19z", false) + paw(c, 17.4, -24.4, 26)) + body(c) + head(c, 0, -H, look) + `</g>`;
/** A yawn, one paw on its belly and one by its mouth. */
export const yawn = (c: Coat, look: Look) => tail(c, "M8 -3q14 3 19 -7") + body(c) + head(c, 0, -H, look) + `<g transform="scale(-1 1)">${arm(c, folded) + paw(c, 4.4, -12.2, -52, 0.9)}</g>` +
  arm(c, "M8.4 -12.6C11.6 -11.6 14 -14 13.6 -18.4L9.4 -18.6C9.4 -17.2 8.8 -16.8 7.6 -17.2") + paw(c, 11, -20, -22, 0.9);
/** Lying down asleep, its head on its paws. */
export const sleep = (c: Coat) => `<path d="M22 -5C31 -3 30 4 18 2.6" fill="none" stroke="${c.body}" stroke-width="3.6" stroke-linecap="round"/><path d="M-8 1C-12 -14 0 -21 11 -20C23 -19 28 -10 26 -3C25 1 22 1 18 1z" fill="${c.body}"/>` +
  `<path d="M12 1C9 -8 20 -12 24 -5" fill="none" stroke="${c.edge}" stroke-width=".8" stroke-linecap="round"/><ellipse cx="13" cy="0" rx="5" ry="2.4" fill="${c.body}" stroke="${c.edge}" stroke-width=".7"/>` +
  head(c, -12, -1.5, { tilt: -9, x: -0.6, y: 1, eyes: "shut" }) + paw(c, -19, 0.2, -82, 0.85) + paw(c, -8.5, 0.6, -96, 0.85);
