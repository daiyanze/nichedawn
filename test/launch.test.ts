// The launch helper: which places are offered, what the prompts say, and that every sentence has its Chinese.
import { describe, expect, test } from "bun:test";
import { kitFrom, launchPrompt, LEFT_OUT, nextLaunchDay, NO_KIT, PLACES, placesFor, readKit, type Kit } from "../src/launch";
import { zh } from "../web/shell/zh";

const kit: Kit = { ...NO_KIT, name: "Muse Export", words: "Saves a chat as a PDF", term: "muse export", link: "https://chromewebstore.google.com/detail/x/abc" };
const place = (id: string) => PLACES.find((p) => p.id === id)!;

describe("the places", () => {
  test("those for developers and for Chinese readers come only when asked for", () => {
    const ids = (k: Partial<Kit>) => placesFor({ ...NO_KIT, ...k }).map((p) => p.id);
    expect(ids({})).not.toContain("devhunt");
    expect(ids({})).not.toContain("v2ex");
    expect(ids({ dev: true, zh: true })).toEqual(PLACES.map((p) => p.id));
  });
  test("each says where its rules were read, and when or that nobody confirmed them", () => {
    expect(new Set(PLACES.map((p) => p.id)).size).toBe(PLACES.length);
    for (const p of PLACES) {
      expect(p.source.length, p.id).toBeGreaterThan(0);
      for (const u of [p.url, ...p.source.map(([, u]) => u)]) expect(u).toStartWith("https://");
      if (p.checked !== null) expect(p.checked).toMatch(/^2\d{3}-\d\d-\d\d$/);
    }
  });
  test("every sentence on the page has its Chinese", () => {
    const said = [...PLACES.flatMap((p) => [p.cost, p.ahead, ...p.rules]), ...LEFT_OUT.map((x) => x.why)].filter(Boolean);
    expect(said.filter((s) => zh(s) === null)).toEqual([]);
    expect(zh("3 of 11 done")).toBe("已完成 3 / 11");
  });
});

describe("the prompts", () => {
  test("carry the extension, the rules and where to read them again", () => {
    const s = launchPrompt(place("producthunt"), kit, "en");
    for (const x of ["Muse Export", "Saves a chat as a PDF", "muse export", kit.link, "at most 60 characters", place("producthunt").source[0]![1], "Never make up numbers"]) expect(s).toContain(x);
    expect(s).not.toContain("Talk to me in Chinese");
  });
  test("ask for no text where a site takes none from an AI", () => {
    for (const p of PLACES) {
      const s = launchPrompt(p, kit, "zh");
      expect(s.includes("Do not write, rewrite or translate"), p.id).toBe(!!p.own);
      expect(s.includes("Write the text in"), p.id).toBe(!p.own);
      expect(s, p.id).toContain("Do not ask for upvotes, installs or good reviews");
      expect(s).toContain("Talk to me in Chinese");
    }
    expect(PLACES.filter((p) => p.own).map((p) => p.id)).toEqual(["hn", "v2ex"]);
  });
  test("what is not filled in is left as a gap to see", () => expect(launchPrompt(place("reddit"), NO_KIT, "en")).toContain("- Name: [name]"));
});

describe("what was typed", () => {
  test("an address fills it in; another extension starts clean", () => {
    const q = (s: string) => new URLSearchParams(s);
    expect(kitFrom(q("x=1"), kit)).toBeNull();
    expect(kitFrom(q("name=Other&term=pdf"), kit)).toEqual({ ...NO_KIT, name: "Other", term: "pdf" });
    expect(kitFrom(q("name=Muse+Export&term=pdf"), kit)).toEqual({ ...kit, term: "pdf" });
  });
  test("a broken or old copy on the device does no harm", () => {
    for (const s of [null, "", "{", "3", '{"kit":3,"done":4}', '{"kit":{"name":7,"dev":"yes"},"done":["gone"]}']) expect(readKit(s)).toEqual({ kit: NO_KIT, done: [] });
    expect(readKit(JSON.stringify({ kit, done: ["hn"] }))).toEqual({ kit, done: ["hn"] });
  });
});

test("a launch day begins at 00:01 in California, summer and winter", () => {
  expect(nextLaunchDay(Date.parse("2026-12-23T14:00:00Z")).toISOString()).toBe("2026-12-24T08:01:00.000Z");
  expect(nextLaunchDay(Date.parse("2026-07-01T14:00:00Z")).toISOString()).toBe("2026-07-02T07:01:00.000Z");
});
