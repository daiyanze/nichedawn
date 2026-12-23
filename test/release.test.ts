// Versions: the numbers, the changelog's parts, and that this repository's own two files agree.
import { describe, expect, test } from "bun:test";
import pkg from "../package.json";
import { DRAFT, draft, next, notes, parts } from "../scripts/release";

const log = "# Changelog\n\nIntro.\n\n## 1.1.0 (2027-01-02)\n\n### New\n\n- B\n\n## 1.0.0 (2026-12-23)\n\n- A\n";

describe("release", () => {
  test("next version", () => {
    expect(next("1.4.2", "patch")).toBe("1.4.3");
    expect(next("1.4.2", "minor")).toBe("1.5.0");
    expect(next("1.4.2", "major")).toBe("2.0.0");
  });
  test("a version's notes are its own part, with a link to its changes", () => {
    expect(notes(log, "1.1.0")).toBe("### New\n\n- B\n\n[Every change in this version](https://github.com/daiyanze/nichedawn/compare/v1.0.0...v1.1.0)\n");
    expect(notes(log, "1.0.0")).toContain("- A\n\n[Every change in this version](https://github.com/daiyanze/nichedawn/commits/v1.0.0)");
    expect(() => notes(log, "9.0.0")).toThrow("no part for 9.0.0");
  });
  test("a draft goes on top, under the introduction", () => {
    const d = draft(log, "1.1.1", "2027-01-03", ["Fix (#9)"]);
    expect(d.startsWith("# Changelog\n\nIntro.\n\n## 1.1.1 (2027-01-03)")).toBe(true);
    expect(parts(d).map((p) => p.version)).toEqual(["1.1.1", "1.1.0", "1.0.0"]);
    expect(parts(d)[0].text).toBe(`${DRAFT}\n\n- Fix (#9)`);
  });
  test("package.json and CHANGELOG.md name the same version, and its text is written", async () => {
    const own = await Bun.file(`${import.meta.dir}/../CHANGELOG.md`).text(), top = parts(own)[0];
    expect(top.version).toBe(pkg.version);
    expect(top.text.length).toBeGreaterThan(0);
    expect(own).not.toContain(DRAFT);
  });
});
