/** The words and the drawing of the page for an address that names nothing, for both places that show it: lost.ts and web/components/lost.tsx. */
import { COATS, place, r1, stand } from "./meerkat";

export const LOST = {
  title: "Page not found", heading: "This page does not exist",
  lede: "The address may be mistyped, or the page was moved or removed",
};

/** "404" set in the site's tiles; the 0 is a burrow, with somebody in it looking for the page. */
export function lostArt(): string {
  const STEP = 21, SIZE = 17.5;
  const FOUR = ["#...#", "#...#", "#...#", "#####", "....#", "....#", "....#"], ZERO = [".#####.", "#.....#", "#.....#", "#.....#", "#.....#", "#.....#", ".#####."];
  let seed = 41;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const glyph = (rows: string[], x0: number) => rows.flatMap((row, y) => [...row].map((c, x) => (c === "#"
    ? `<rect x="${r1(x0 + x * STEP)}" y="${y * STEP}" width="${SIZE}" height="${SIZE}" rx="3.9" opacity="${r1(0.7 + rnd() * 0.3)}"/>` : ""))).join("");
  // 5, 7 and 5 tiles wide, with a tile and a half between them
  const zero = 6.5 * STEP, last = 15 * STEP, w = last + 4 * STEP + SIZE, h = 6 * STEP + SIZE;
  return `<svg class="lostart" viewBox="0 0 ${w} ${h}" aria-hidden="true"><g fill="currentColor">${glyph(FOUR, 0)}${glyph(ZERO, zero)}${glyph(FOUR, last)}</g>` +
    `${place(r1(zero + 3 * STEP + SIZE / 2), 6 * STEP - 2, 2, false, stand(COATS.orange, { tilt: -8, x: -1.6, y: 0.6 }))}</svg>`;
}
