import { expect, test } from "bun:test";
import { categoryName, publisherName } from "../web/lib/names";
import { zh } from "../web/shell/zh";

test("a category is written in words, a kind of theme as one", () => {
  expect(categoryName("make_chrome_yours/privacy")).toBe("Privacy");
  expect(categoryName("lifestyle/well_being")).toBe("Well being");
  expect(categoryName("lifestyle/games")).toBe("Games");
  expect(categoryName("games")).toBe("Games theme");
  expect(categoryName(null)).toBe("");
});

test("a publisher keeps its name; a bare code is cut short", () => {
  expect(publisherName("Cropcake", "u24783e1ad869c7cb05c4bdee55670252")).toBe("Cropcake");
  expect(publisherName("", "u24783e1ad869c7cb05c4bdee55670252")).toBe("Publisher 24783e1a");
});

test("both have Chinese wording", () => {
  expect(zh("Games theme")).toBe("游戏主题");
  expect(zh("Well being")).toBe("健康");
  expect(zh("Publisher 24783e1a")).toBe("发布者 24783e1a");
});

test("an extension that left says since when under its name", () => {
  expect(zh("Missing since 2026-12-18")).toBe("2026-12-18 起消失");
});
