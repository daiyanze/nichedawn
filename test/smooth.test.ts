import { expect, test } from "bun:test";
import { smoothArea, smoothLine } from "../web/components/smooth";

const nums = (d: string) => d.match(/-?\d+(\.\d+)?/g)!.map(Number);

test("a smooth line passes through every point and never goes outside their range", () => {
  const p = [[0, 50], [10, 50], [20, 10], [30, 40], [40, 40]] as const;
  const d = smoothLine(p);
  expect(d.startsWith("M0.0,50.0")).toBe(true);
  for (const q of p.slice(1)) expect(d).toContain(`${q[0].toFixed(1)},${q[1].toFixed(1)}`);
  // control points stay within the min..max of y, so the curve can't overshoot
  const ys = nums(d).filter((_, i) => i % 2 === 1);
  expect(Math.min(...ys)).toBeGreaterThanOrEqual(10);
  expect(Math.max(...ys)).toBeLessThanOrEqual(50);
});

test("a flat run stays flat", () => {
  const d = smoothLine([[0, 5], [10, 5], [20, 5]]);
  expect(nums(d).filter((_, i) => i % 2 === 1).every((y) => y === 5)).toBe(true);
});

test("two points draw a straight line, one point no area", () => {
  expect(smoothLine([[0, 1], [5, 2]])).toBe("M0.0,1.0L5.0,2.0");
  expect(smoothArea([[0, 1]], 9)).toBe("");
});

test("the area closes down to the baseline", () => {
  const d = smoothArea([[0, 1], [5, 2], [9, 0]], 20);
  expect(d.startsWith("M0.0,20.0L0.0,1.0")).toBe(true);
  expect(d.endsWith("L9.0,20.0Z")).toBe(true);
});
