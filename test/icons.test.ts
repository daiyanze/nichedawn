import { expect, test } from "bun:test";
import { ICONS, ic, withIcons } from "../web/components/icons";

const shell = await Bun.file("web/index.html").text();

test("every icon the page shell names is in the set", () => {
  const names = [...shell.matchAll(/<!--ic:([a-z-]+)-->/g)].map((m) => m[1]!);
  expect(names.length).toBeGreaterThan(12);
  const out = withIcons(shell);
  expect(out).not.toContain("<!--ic:");
  for (const n of names) expect(out).toContain(`class="ic ic-${n}"`);
  expect(() => withIcons("<!--ic:nope-->")).toThrow();
});

test("an icon takes its colour and line from the page, never from itself", () => {
  for (const [name, body] of Object.entries(ICONS)) expect(body, name).not.toMatch(/stroke|fill|style=/);
});

test("an icon that stands alone says what it is", () => {
  expect(ic("close")).toContain('aria-hidden="true"');
  expect(ic("close", "Clear")).toContain('role="img" aria-label="Clear"');
});
