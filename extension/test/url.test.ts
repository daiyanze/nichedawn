import { expect, test } from "bun:test";
import { placeOf } from "../src/url";

test("an extension's store page gives its id, its reviews too", () => {
  for (const u of ["https://chromewebstore.google.com/detail/x/abcdefghijklmnopabcdefghijklmnop", "https://chromewebstore.google.com/detail/abcdefghijklmnopabcdefghijklmnop/reviews?hl=en", "https://chrome.google.com/webstore/detail/x/abcdefghijklmnopabcdefghijklmnop"])
    expect(placeOf(u)).toEqual({ kind: "item", id: "abcdefghijklmnopabcdefghijklmnop" });
});

test("anything that is not an extension's store page is another place", () => {
  for (const u of ["https://chromewebstore.google.com/", "https://chromewebstore.google.com/detail/x/tooshort", "https://example.com/detail/x/abcdefghijklmnopabcdefghijklmnop",
    "https://chromewebstore.google.com/category/extensions", "https://example.com/search/claude", "http://chromewebstore.google.com/search/claude",
    "chrome://extensions", "", undefined, null, "not a url", "https://chromewebstore.google.com/search/claude%20export", "https://chromewebstore.google.com/search/%E0%A4%A"])
    expect(placeOf(u).kind).toBe("other");
});
