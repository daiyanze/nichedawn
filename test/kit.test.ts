// The starter kit: what goes in it, and that the .zip is a real one.
import { describe, expect, test } from "bun:test";
import { crc32, kitName, kitSlug, kitSummary, starterKit, zipStore } from "../web/lib/kit";
import type { Brief } from "../src/brief";

const brief = (o: Partial<Brief> = {}): Brief => ({
  term: "chatgpt dots", verdict: "WATCH", score: 48, reasons: "", host: "chatgpt", category: "Tools", matched: 1, entrants: 1, wave_days: 5, days_left: 9,
  rivals: [{ id: "a", name: "ChatGPT Dots for Chrome", users: 23, age: 5, rating: null, ratings: 0, updated_days: 2, site: null, publisher: null, publisher_id: null }],
  weak: ["The biggest one has only 23 users."], hints: [], flags: [], gap: null, ...o,
});

describe("starter kit", () => {
  test("holds a Manifest V3 skeleton that asks for little, the prompt and the listing draft", () => {
    const files = starterKit(brief());
    expect(files.map((f) => f.name)).toEqual(["manifest.json", "popup.html", "popup.js", "background.js", "PROMPT.md", "STORE.md", "README.md"]);
    const m = JSON.parse(files[0].text);
    expect(m).toMatchObject({ manifest_version: 3, name: "Chatgpt Dots", permissions: ["activeTab", "storage"], action: { default_popup: "popup.html" }, background: { service_worker: "background.js" } });
    expect(m.host_permissions).toBeUndefined();
    expect(files[4].text).toContain('Build a Chrome extension for the search term "chatgpt dots".');
    expect(files[5].text).toContain("ChatGPT Dots for Chrome: 23 users");
    expect(files[6].text).toContain("About 9 days are left");
  });

  test("every file the manifest names is in the kit", () => {
    const files = starterKit(brief()), names = new Set(files.map((f) => f.name)), m = JSON.parse(files[0].text);
    expect(names.has(m.action.default_popup) && names.has(m.background.service_worker)).toBe(true);
  });

  test("name and summary stay inside the store's limits", () => {
    const long = brief({ term: "a very long search term ".repeat(8).trim(), host: null });
    expect(kitName(long).length).toBeLessThanOrEqual(75);
    expect(kitSummary(long).length).toBeLessThanOrEqual(132);
    expect(kitSlug("GPT-6.1 / usage!")).toBe("gpt-6-1-usage");
  });

  test("warnings from the brief reach the README", () => {
    expect(starterKit(brief({ flags: ["Needs a device to test (printer)."] }))[6].text).toContain("## Careful\n- Needs a device to test (printer).");
  });
});

describe("zip", () => {
  test("crc32 of the standard check string", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  test("the archive lists every file and its parts add up", () => {
    const files = [{ name: "a.txt", text: "héllo" }, { name: "b/c.json", text: "{}\n" }];
    const z = zipStore(files, "kit", new Date(2026, 11, 18, 10, 0, 0)), v = new DataView(z.buffer);
    const end = z.length - 22;
    expect(v.getUint32(0, true)).toBe(0x04034b50);
    expect(v.getUint32(end, true)).toBe(0x06054b50);
    expect(v.getUint16(end + 10, true)).toBe(2);
    expect(v.getUint32(end + 16, true) + v.getUint32(end + 12, true)).toBe(end);
    // first entry: name, then the bytes as written (stored, UTF-8)
    const nameLen = v.getUint16(26, true), size = v.getUint32(18, true);
    expect(new TextDecoder().decode(z.slice(30, 30 + nameLen))).toBe("kit/a.txt");
    expect(new TextDecoder().decode(z.slice(30 + nameLen, 30 + nameLen + size))).toBe("héllo");
  });
});

import { isExternal } from "../web/components/ui";
test("outside links are told apart from the site's own", () => {
  const o = "https://nichedawn.example";
  expect(isExternal("https://chromewebstore.google.com/detail/x/abc", o)).toBe(true);
  expect(isExternal("http://example.com", o)).toBe(true);
  expect(isExternal("/term?t=ai", o)).toBe(false);
  expect(isExternal(`${o}/feed.xml`, o)).toBe(false);
  expect(isExternal("mailto:a@b.c", o)).toBe(false);
});
