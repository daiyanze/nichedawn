import { expect, test } from "bun:test";
import { filterRanked, rank } from "../ui/palette";

test("a match at the start ranks above one inside, misses drop out", () => {
  expect(rank(["Scan log"], "scan")).toBe(0);
  expect(rank(["Scan log"], "log")).toBe(1);
  expect(rank(["Scan log"], "x")).toBe(-1);
  // any of the names counts: a translated label, say
  expect(rank(["Today", "今天"], "今")).toBe(0);
  const items = [{ label: "Wins" }, { label: "This week" }, { label: "Week" }];
  expect(filterRanked(items, "We").map((i) => i.label)).toEqual(["Week", "This week"]);
});

test("list keys wrap around and ignore other keys", async () => {
  const { stepKey } = await import("../ui/dom");
  expect(stepKey("ArrowDown", 2, 3)).toBe(0);
  expect(stepKey("ArrowUp", 0, 3)).toBe(2);
  expect(stepKey("ArrowDown", -1, 3)).toBe(0);
  expect(stepKey("Home", 2, 3)).toBe(0);
  expect(stepKey("End", 0, 3)).toBe(2);
  expect(stepKey("a", 0, 3)).toBeNull();
  expect(stepKey("ArrowDown", 0, 0)).toBeNull();
});
