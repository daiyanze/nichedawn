import { expect, test } from "bun:test";
import { replay } from "../src/replay";
import type { Item } from "../src/types";

const day = (d: string) => Date.parse(d + "T00:00:00Z") / 1000;
const it = (id: string, name: string, created: string, users: number): Item => ({ id, name, users, rating: null, nr: null, cat: "productivity/tools", created: day(created), site: id });

test("a term is found on the first replayed day it is concentrated in new extensions, and its later entrants are counted apart", () => {
  const items = [
    it("old", "Sheet Helper", "2024-01-01", 5000),
    it("a", "Zorblat Counter", "2026-03-01", 40000),
    it("b", "Zorblat Usage", "2026-03-03", 300),
    it("c", "My Zorblat", "2026-03-05", 20),
    it("d", "Zorblat Late", "2026-05-01", 2000),
    it("e", "Zorblat Later", "2026-12-10", 9), // too young to count as an outcome
  ];
  const r = replay(items, "2026-12-20");
  expect(r.rows.length).toBe(1);
  const [w] = r.rows;
  expect(w.term).toBe("zorblat");
  expect(w.day >= "2026-03-05" && w.day <= "2026-03-12").toBe(true);
  expect([w.then, w.after, w.id, w.users, w.lag, w.after_users, w.k1]).toEqual([3, 2, "a", 40000, 0, 2000, 2]);
  expect(r.leaders).toEqual({ n: 1, k1: 1, k10: 1 });
  expect(r.late).toEqual({ n: 1, k1: 1, k10: 0 });
  expect(r.base.n).toBe(4);
  expect(r.payoff.bands.map((b) => b.n)).toEqual([1, 2, 0, 0, 1]);
});

test("a term older extensions already carry is not found", () => {
  const items = [it("o1", "Zorblat One", "2024-01-01", 1), it("o2", "Zorblat Two", "2024-02-01", 1),
    it("a", "Zorblat Counter", "2026-03-01", 1), it("b", "Zorblat Usage", "2026-03-03", 1), it("c", "My Zorblat", "2026-03-05", 1)];
  expect(replay(items, "2026-12-20").rows).toEqual([]);
});
