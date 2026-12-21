import { expect, test } from "bun:test";
import { grams } from "../src/terms";
import { hasAll, hasAllIn, hasPhrase, stat, toks } from "../src/check";
import { matchTerm } from "../src/pipeline";

const multi = (name: string) => [...grams(name)].filter((g) => g.includes(" "));

test("a run of words stops at a mark between parts of a name", () => {
  expect(multi("ChatGPT Exporter: Save Chats, Projects & Files")).not.toContain("exporter save");
  expect(multi("ChatGPT Exporter: Save Chats, Projects & Files")).toContain("save chats");
  expect(multi("Snatchr — Media Downloader for X, TikTok & Instagram")).not.toContain("x tiktok");
  expect(multi("Free Auto Refresh: Auto Reload")).not.toContain("refresh auto");
  expect(multi("KAVENTOR - Etsy Product Research")).toContain("etsy product research");
  // a hyphen inside a word joins
  expect(multi("Auto-Refresh Plus")).toContain("auto refresh");
});

test("no joining word at either end, in English or the store's other big languages", () => {
  expect(multi("Sonito Stickers con sonido")).not.toContain("stickers con");
  expect(multi("Polypets Virtual Pet That Lives")).not.toContain("that lives");
  expect(multi("AutoClip Clip Any Video")).not.toContain("clip any");
  expect(multi("Translate for YouTube")).toContain("translate for youtube");
});

test("no word twice", () => {
  expect(multi("Form Filler Fill Forms")).not.toContain("filler fill");
  expect(multi("Image Saver Save Images")).not.toContain("image saver save");
  expect(multi("Tab Tabs Manager")).not.toContain("tab tabs");
});

test("words match whole, plurals too", () => {
  const w = new Set(toks("Copy Tables to Sheets"));
  expect(hasAll(w, ["table"])).toBe(true);
  expect(hasAll(w, ["tab"])).toBe(false);
  expect(hasAll(new Set(toks("Tabs saver")), ["tab"])).toBe(true);
  expect(hasAll(new Set(toks("Tab saver")), ["tabs"])).toBe(true);
  expect(hasAllIn("stab saver", ["tab"])).toBe(false);
  expect(hasPhrase("export chatgpt chats to pdf", ["chatgpt", "chat"])).toBe(true);
  expect(hasPhrase("chatgpt dots", ["chat"])).toBe(false);
});

test("matchTerm and stat use whole words", () => {
  const names: [string, string][] = [["a", "tab manager"], ["b", "table copier"], ["c", "tabs saver"]];
  expect(matchTerm("tab", names).ids).toEqual(["a", "c"]);
  const s = stat("tab", [{ id: "b", name: "Table copier", users: 50000, created: null } as any]);
  expect(s.big_rel).toBe(0);
});
