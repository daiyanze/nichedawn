// The check of a draft before it is submitted: what each rule finds, what it leaves alone, and that every sentence has its Chinese.
import { describe, expect, test } from "bun:test";
import { LISTING } from "../src/config";
import { besideOf, checkDraft, DraftError, repeated, RULE_IDS, RULES, sayOf, sourceOf, type Finding } from "../src/draft";
import { zh } from "../web/shell/zh";

const GOOD = { manifest_version: 3, name: "Tab Sorter", version: "1.0.2", description: "Sorts the tabs of a window", icons: { "16": "i/16.png", "128": "i/128.png" }, permissions: ["storage"] };
const run = (over: object, more: { about?: string; messages?: string; set?: Partial<typeof LISTING.first> } = {}) =>
  checkDraft({ manifest: JSON.stringify({ ...GOOD, ...over }), messages: more.messages ?? "", about: more.about ?? "" }, { ...LISTING.first, ...more.set });
const ids = (...a: Parameters<typeof run>) => run(...a).findings.map((f) => f.id);
const listed = (id: string, ...a: Parameters<typeof run>) => run(...a).findings.find((f) => f.id === id)?.list?.map((x) => x.name);

describe("the file", () => {
  test("a good one has nothing to say", () => expect(run({})).toMatchObject({ findings: [], looked: RULE_IDS.length, more: false, side: { name: "Tab Sorter", perms: ["storage"], hosts: [], mv: 3 } }));
  test("comments are found, and an address in a string is none", () => {
    const text = JSON.stringify({ ...GOOD, homepage_url: "https://x.test/*a*/" }, null, 1);
    const at = (manifest: string) => checkDraft({ manifest, messages: "", about: "" }, LISTING.first).findings.map((f) => f.id);
    expect(at(text)).toEqual([]);
    expect(at(`// mine\n${text.replace("{", "{ /* \" */")}`)).toEqual(["comments"]);
  });
  test("one that cannot be read is said so, and which one", () => {
    const fail = (manifest: string, messages = "") => { try { checkDraft({ manifest, messages, about: "" }, LISTING.first); } catch (e) { return e; } };
    for (const bad of ["", "{", "[]", "3", '{\n "a": 1,\n}']) expect(fail(bad), bad).toBeInstanceOf(DraftError);
    expect(fail(JSON.stringify(GOOD), "{")).toMatchObject({ file: "messages", fault: { why: "open" } });
  });
  test("each finding knows where it stands", () => {
    const manifest = JSON.stringify({ ...GOOD, version: "1.02", icons: { "16": "tabs" }, permissions: ["storage", "tabs", "activeTab"], host_permissions: ["<all_urls>", "https://x.test"], background: { scripts: ["a.js"] } }, null, 2);
    const at = Object.fromEntries(checkDraft({ manifest, messages: "", about: "tab ".repeat(6) }, LISTING.first).findings.map((f) => [f.id, f.at!.map((r) => manifest.slice(r.from, r.to))]));
    expect(at).toEqual({ version: ['"version": "1.02"'], icon: ['"icons"'], old: ['"scripts"'], pattern: ['"https://x.test"'], needless: ['"tabs"', '"activeTab"'], everySite: ['"<all_urls>"'], slow: ['"tabs"'], privacy: ['"tabs"'], repeats: [] });
    expect(run({ description: "" }).findings[0]!.at).toHaveLength(1);
    expect(run({ description: undefined }).findings[0]!.at).toEqual([]);
  });
});

describe("what Chrome does not take", () => {
  test("lengths, versions, icons and what is missing", () => {
    expect(run({ name: "x".repeat(76), short_name: "y".repeat(13), description: "z".repeat(133) }).findings.map((f) => [f.id, f.n, f.most])).toEqual([["nameLong", 76, 75], ["shortName", 13, 12], ["summaryLong", 133, 132]]);
    expect(ids({ name: "名".repeat(75), description: "字".repeat(132) }, { set: { off: ["repeats"] } })).toEqual([]);
    expect(ids({ name: undefined, description: " ", icons: undefined, version: undefined })).toEqual(["noName", "version", "noSummary", "icon"]);
    for (const v of ["1", "0.1", "1.2.3.65535"]) expect(ids({ version: v }), v).toEqual([]);
    for (const v of ["0", "0.0.0.0", "1.02", "1.2.3.4.5", "1.65536", "1.0-beta", 1]) expect(ids({ version: v }), String(v)).toEqual(["version"]);
    expect(listed("iconType", { icons: { "128": "a.png", "48": "b.SVG" }, action: { default_icon: "c.webp" } })).toEqual(["b.SVG", "c.webp"]);
    expect(ids({ description: "Sorts <b>tabs</b>" })).toEqual(["html"]);
    expect(ids({ description: "Keeps < 5 tabs and > 3 windows" })).toEqual([]);
  });
  test("Manifest V2, and its keys in a V3 one", () => {
    expect(ids({ manifest_version: 2, browser_action: {}, permissions: ["https://x.test/*"] })).toEqual(["version3"]);
    expect(run({ browser_action: {}, background: { scripts: ["a.js"], persistent: false }, content_security_policy: "script-src 'self'", web_accessible_resources: ["a.png"] }).findings[0]!.list!.map((x) => x.name))
      .toEqual(["browser_action", "background.scripts", "background.persistent", "content_security_policy", "web_accessible_resources"]);
    // for Firefox, beside the service worker
    expect(ids({ background: { service_worker: "a.js", scripts: ["a.js"] } })).toEqual([]);
  });
  test("sites in the wrong place or written in a way Chrome does not know", () => {
    expect(listed("misplaced", { permissions: ["storage", "https://x.test/*"] })).toEqual(["https://x.test/*"]);
    expect(ids({ host_permissions: ["https://*.x.test/*", "*://x.test/a/*", "http://localhost:3000/*", "http://[::1]/*", "file:///*"] })).toEqual([]);
    const bad = ["https://x.test", "https://*x.test/*", "https://www.*.test/*", "x.test/*", "ftp://x.test/*", "file://x/*"];
    expect(listed("pattern", { content_scripts: [{ matches: bad, js: ["a.js"] }] })).toEqual(bad);
  });
  test("a policy that lets other code in", () => {
    expect(listed("policy", { content_security_policy: { extension_pages: "script-src 'self' 'unsafe-eval' https://cdn.test; object-src 'self'; img-src https://pics.test" } })).toEqual(["'unsafe-eval'", "https://cdn.test"]);
    expect(ids({ content_security_policy: { extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'none'", sandbox: "script-src 'unsafe-eval'" } })).toEqual([]);
  });
  test("a name from _locales is asked for, then read", () => {
    const over = { name: "__MSG_appName__", description: "__MSG_about__", default_locale: "en" };
    expect(run(over)).toMatchObject({ more: true, findings: [], side: { name: "", summary: null } });
    expect(ids({ ...over, default_locale: undefined })).toEqual(["locale"]);
    const messages = JSON.stringify({ appname: { message: "Tab Sorter" }, about: { message: "z".repeat(140) } });
    expect(run(over, { messages })).toMatchObject({ more: false, findings: [{ id: "summaryLong", n: 140 }], side: { name: "Tab Sorter" } });
  });
});

describe("what is worth a look", () => {
  test("access to every site, and what it makes needless", () => {
    const r = run({ permissions: ["tabs", "activeTab", "scripting"], host_permissions: ["<all_urls>"] });
    expect(r.findings.map((f) => f.id)).toEqual(["needless", "everySite", "slow", "privacy"]);
    expect(r.findings[0]!.list!.map((x) => x.name)).toEqual(["tabs", "activeTab"]);
    expect(ids({ permissions: ["activeTab", "scripting"] })).toEqual([]);
    expect(ids({ permissions: ["activeTab"], optional_host_permissions: ["<all_urls>"] })).toEqual([]);
  });
  test("cookies need sites, and are slow only with them", () => {
    expect(ids({ permissions: ["cookies"] })).toEqual(["needless", "privacy"]);
    expect(ids({ permissions: ["cookies"], host_permissions: ["https://x.test/*"] })).toEqual(["slow", "privacy"]);
  });
  test("names Chrome does not know", () => {
    expect(listed("unknown", { permissions: ["storage", "tab"], optional_permissions: ["contextMenu", "history"] })).toEqual(["tab", "contextMenu"]);
    expect(ids({ permissions: ["webRequestBlocking"] })).toEqual(["blocking"]);
  });
  test("a word used too often, in any script", () => {
    expect(repeated(`${"PDF export, ".repeat(6)}for you and you and you and you and you and you`, 5)).toEqual([{ name: "pdf", n: 6 }, { name: "export", n: 6 }]);
    expect(repeated("PDF ".repeat(5), 5)).toEqual([]);
    expect(repeated("翻译网页。".repeat(6), 5).map((x) => x.name)).toContain("翻译");
    expect(ids({}, { about: "tab ".repeat(6) })).toEqual(["repeats"]);
  });
  test("the administrator's numbers and rules hold", () => {
    expect(ids({}, { about: "tab ".repeat(6), set: { repeats: 6 } })).toEqual([]);
    expect(ids({ permissions: ["alarms"] }, { set: { slow: ["alarms"] } })).toEqual(["slow"]);
    expect(run({ version: "0", icons: {} }, { set: { off: ["version"] } })).toMatchObject({ looked: RULE_IDS.length - 1, findings: [{ id: "icon" }] });
  });
});

test("every rule says where it was read, and every sentence has its Chinese", () => {
  const said: string[] = [];
  for (const id of RULE_IDS) {
    const [label, url, day] = sourceOf(id);
    expect(url).toStartWith("https://developer.chrome.com/docs/");
    expect(day).toMatch(/^2\d{3}-\d\d-\d\d$/);
    for (const f of [{ id }, { id, n: 2, most: 5, list: [] }] as Finding[]) said.push(...sayOf(f).filter((s) => !s.includes("undefined")));
    said.push(label, RULES[id].what, `Read on ${day}`, ...(id === "needless" ? [{ to: "every" }, { to: "sites" }] : id === "old" ? [{}, { to: "action" }] : [{ n: 7 }]).map((x) => besideOf(id, x)).filter((s) => s !== null));
  }
  // names that are the same in both
  expect([...new Set(said)].filter((s) => zh(s) === null && !["webRequestBlocking", "Manifest V3"].includes(s))).toEqual([]);
});
