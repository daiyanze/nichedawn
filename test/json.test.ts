// The reader of the JSON editor: it agrees with JSON.parse, says where a mistake is, and formats without changing what is said.
import { describe, expect, test } from "bun:test";
import { bitsOf, faultSays, formatJson, lineOf, readJson, withoutComments, type Why } from "../src/json";
import { zh } from "../web/shell/zh";

const DOC = { name: "Tab \"Sorter\" 名", n: [1, -2.5e3, true, null], icons: { "128": "a.png", "16": "b.png" }, none: {}, no: [], deep: [{ matches: ["<all_urls>"], js: ["x".repeat(50), "y".repeat(50)] }] };

test("it agrees with JSON.parse on what is JSON", () => {
  const whole = JSON.stringify(DOC, null, 2), ok = (s: string) => { try { JSON.parse(s); return true; } catch { return false; } };
  // every way to leave one character out, or to double it
  for (let i = 0; i < whole.length; i++) for (const s of [whole.slice(0, i) + whole.slice(i + 1), whole.slice(0, i) + whole[i] + whole.slice(i)]) expect(readJson(s).fault === null, s).toBe(ok(s));
});

test("a mistake is named, on its line", () => {
  const said = (s: string): [Why, number] | null => { const f = readJson(s).fault; return f && [f.why, lineOf(s, f.from)]; };
  expect(said("")).toEqual(["empty", 1]);
  expect(said("[]")).toEqual(["object", 1]);
  expect(said('{\n "a": 1\n "b": 2\n}')).toEqual(["comma", 2]);
  expect(said('{\n "a": 1,\n}')).toEqual(["lastComma", 2]);
  expect(said('{\n "a": [1,\n 2,\n ]}')).toEqual(["lastComma", 3]);
  expect(said('{\n "a" 1\n}')).toEqual(["colon", 2]);
  expect(said("{\n a: 1\n}")).toEqual(["quotes", 2]);
  expect(said("{\n \"a\": 'b'\n}")).toEqual(["quotes", 2]);
  expect(said('{\n "a": "b,\n "c": 1\n}')).toEqual(["string", 2]);
  expect(said('{\n "a": ,\n}')).toEqual(["value", 2]);
  expect(said('{\n "a": tru\n}')).toEqual(["value", 2]);
  expect(said('{\n "a": [1\n')).toEqual(["open", 2]);
  expect(said('{\n "a": 1]\n}')).toEqual(["close", 2]);
  expect(said("{}\n}")).toEqual(["after", 2]);
  for (const s of Object.values(faultSays)) expect(zh(s), s).not.toBeNull();
});

test("comments are read, and an address is none", () => {
  const s = '// mine\n{ "a": "https://x.test/*b*/" /* c */ }', r = readJson(s);
  expect(r.fault).toBeNull();
  expect(JSON.parse(withoutComments(s, r.tokens))).toEqual({ a: "https://x.test/*b*/" });
});

describe("formatting", () => {
  test("says the same, in the same order, and settles", () => {
    const min = '{"z":1,"128":[1,2],"16":{"a":[]},"list":["' + "x".repeat(50) + '","' + "y".repeat(50) + '"]}', nice = formatJson(min);
    expect(nice).toBe(`{\n  "z": 1,\n  "128": [1, 2],\n  "16": {\n    "a": []\n  },\n  "list": [\n    "${"x".repeat(50)}",\n    "${"y".repeat(50)}"\n  ]\n}\n`);
    expect(formatJson(nice)).toBe(nice);
    expect(JSON.parse(formatJson(JSON.stringify(DOC)))).toEqual(DOC);
  });
  test("comments stay beside what they were beside", () => {
    const s = '// top\n{\n"a": 1, // one\n/* two */\n"b": [ // in\n2]}', nice = '// top\n{\n  "a": 1, // one\n  /* two */\n  "b": [ // in\n    2\n  ]\n}\n';
    expect(formatJson(s)).toBe(nice);
    expect(formatJson(nice)).toBe(nice);
  });
});

test("the drawn pieces are the text, and carry its marks", () => {
  const s = '{\r\n  "a": "b", /* one\n two */\n\n  "名": [1]\n', from = s.indexOf('"a"');
  const rows = bitsOf(s, readJson(s).tokens, [{ from, to: from + 8, cls: "x" }]);
  expect(rows.map((r) => r.map((b) => b.s).join("")).join("\n")).toBe(s);
  expect(rows[1]!.filter((b) => b.mark).map((b) => b.s).join("")).toBe('"a": "b"');
});
