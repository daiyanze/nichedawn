// The check of the person's own extensions: the store list file (src/listed.ts) and what is said of each extension.
import { describe, expect, test } from "bun:test";
import { listedFile, readListed } from "../../src/listed";
import { compare, type Installed } from "../src/installed";

const id = (s: string) => (s + "a".repeat(32)).slice(0, 32);
const at = (day: string) => ({ updated: Date.parse(day) / 1000 });
const GONE = id("gone"), NEW = id("new".replace(/[^a-p]/g, "b")), ASKED = id("okd"), OLD = id("old"), FINE = id("fine".replace("n", "p")), HIGH = "p".repeat(32), DEAD = id("dead");
const file = listedFile("2026-12-22", [FINE, HIGH, OLD, DEAD, NEW, "not an id"], new Map([[FINE, at("2026-12-01")], [OLD, at("2021-03-04")], [HIGH, at("2024-12-22")]]), new Set([NEW]), [ASKED]);
const store = readListed(file.buffer as ArrayBuffer);
const ext = (i: string, more: Partial<Installed> = {}): Installed => ({ id: i, name: i.slice(0, 4), enabled: true, type: "extension", updateUrl: "https://clients2.google.com/service/update2/crx", installType: "normal", ...more } as Installed);

describe("the store list", () => {
  test("gives back the day and each extension's last update, seven bytes an extension", () => {
    expect(store.day).toBe("2026-12-22");
    expect(file.length).toBe(4 + 5 * 7);
    expect([FINE, OLD, HIGH].map(store.find)).toEqual(["2026-12-01", "2021-03-04", "2024-12-22"]);
  });
  test("an address no scan could read is not in the store; one new that day or removed on request is, without a date", () => {
    expect([DEAD, GONE, "x"].map(store.find)).toEqual([null, null, null]);
    expect([NEW, ASKED].map(store.find)).toEqual(["", ""]);
  });
  test("finds every one of many", () => {
    const many = Array.from({ length: 5000 }, (_, i) => [...Bun.hash(String(i)).toString(16).padStart(16, "0").repeat(2)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join(""));
    const l = readListed(listedFile("2026-12-22", many.slice(0, 4000), new Map(many.map((i) => [i, at("2025-05-05")])), new Set(), []).buffer as ArrayBuffer);
    expect(many.slice(0, 4000).every((i) => l.find(i) === "2025-05-05")).toBe(true);
    expect(many.slice(4000).every((i) => l.find(i) === null)).toBe(true);
  });
  test("a cut or empty answer is an error, not a store with nothing in it", () => {
    expect(() => readListed(new ArrayBuffer(0))).toThrow();
    expect(() => readListed(file.slice(0, 4).buffer as ArrayBuffer)).toThrow();
    expect(() => readListed(file.slice(0, 20).buffer as ArrayBuffer)).toThrow();
  });
});

describe("what is said of the installed ones", () => {
  test("missing, old and fine; themes and the panel itself are left out", () => {
    const r = compare([ext(GONE, { enabled: false }), ext(FINE), ext(OLD), ext(HIGH), ext(NEW), ext(ASKED), ext(id("theme".replace(/[^a-p]/g, "c")), { type: "theme" }), ext(id("me"))], store, id("me"));
    expect(r.missing).toEqual([{ id: GONE, name: "gone", enabled: false, updated: "" }]);
    expect(r.old.map((x) => x.id)).toEqual([OLD, HIGH]); // the longest first; two years to the day counts
    expect([r.fine, r.elsewhere]).toEqual([3, 0]);
  });
  test("one that is not from the Chrome Web Store is counted, never called missing", () => {
    const r = compare([ext(GONE, { installType: "development" }), ext(DEAD, { updateUrl: "https://edge.microsoft.com/extensionwebstorebase/v1/crx" }), ext(id("p"), { updateUrl: undefined })], store, "");
    expect([r.missing.length, r.elsewhere]).toEqual([0, 3]);
  });
  test("Google Docs Offline comes with Chrome and is not in the store's list: not called missing", () => {
    expect(compare([ext("ghbmnnjooekpmoecnnnilnnbdlolhkhi")], store, "").missing).toEqual([]);
  });
});
