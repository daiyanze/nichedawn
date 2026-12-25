import { expect, test } from "bun:test";
import { cleanWords, placeOf } from "../src/url";

test("a store search gives its term, cleaned like the site's check", () => {
  expect(placeOf("https://chromewebstore.google.com/search/claude%20export")).toEqual({ kind: "search", term: "claude export", typed: "claude export" });
  expect(placeOf("https://chromewebstore.google.com/search/ChatGPT%20Dots?hl=en&utm_source=x")).toMatchObject({ term: "chatgpt dots" });
  expect(placeOf("https://chromewebstore.google.com/search/remove+google+sidebar")).toMatchObject({ term: "remove google sidebar" });
  expect(placeOf("https://chromewebstore.google.com/search/gpt-6.1%20usage/")).toMatchObject({ term: "gpt 6.1 usage" });
  expect(placeOf("https://chrome.google.com/webstore/search/muse%20export")).toMatchObject({ term: "muse export" });
});

test("an extension's store page gives its id, its reviews too", () => {
  for (const u of ["https://chromewebstore.google.com/detail/x/abcdefghijklmnopabcdefghijklmnop", "https://chromewebstore.google.com/detail/abcdefghijklmnopabcdefghijklmnop/reviews?hl=en", "https://chrome.google.com/webstore/detail/x/abcdefghijklmnopabcdefghijklmnop"])
    expect(placeOf(u)).toEqual({ kind: "item", id: "abcdefghijklmnopabcdefghijklmnop" });
});

test("anything that is not a store search or an extension is another place", () => {
  for (const u of ["https://chromewebstore.google.com/", "https://chromewebstore.google.com/detail/x/tooshort", "https://example.com/detail/x/abcdefghijklmnopabcdefghijklmnop",
    "https://chromewebstore.google.com/category/extensions", "https://example.com/search/claude", "http://chromewebstore.google.com/search/claude",
    "chrome://extensions", "", undefined, null, "not a url", "https://chromewebstore.google.com/search/%E0%A4%A"])
    expect(placeOf(u).kind).toBe("other");
});

test("a search with no readable words says so", () => {
  expect(placeOf("https://chromewebstore.google.com/search/%E7%BF%BB%E8%AF%91")).toEqual({ kind: "search-unreadable", typed: "翻译" });
  expect(placeOf("https://chromewebstore.google.com/search/a")).toEqual({ kind: "search-unreadable", typed: "a" });
});

test("long searches are cut to the check's limits", () => {
  expect(cleanWords("one two three four five six seven eight")).toBe("one two three four five six");
  expect(cleanWords("x".repeat(80))!.length).toBeLessThanOrEqual(60);
  expect(cleanWords("  ")).toBeNull();
});
