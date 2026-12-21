// The Method page states the rules with the numbers the code uses, in both languages.
import { describe, expect, test } from "bun:test";
import { JUDGE, SCAN, USER_AGENT } from "../src/config";
import { methodSections } from "../web/lib/methodtext";

describe("method page", () => {
  test("both languages have the same sections", () => {
    expect(methodSections("zh").map((s) => s[0])).toEqual(methodSections("en").map((s) => s[0]));
  });
  test("the thresholds shown are the ones in the code", () => {
    for (const l of ["en", "zh"] as const) {
      const all = methodSections(l).map((s) => s[2]).join("\n");
      expect(all).toContain(USER_AGENT);
      expect(all).toContain(JUDGE.takenUsers.toLocaleString("en-US"));
      expect(all).toContain(String(SCAN.matchCap));
      expect(all).toContain(String(JUDGE.lateDays));
    }
  });
});
