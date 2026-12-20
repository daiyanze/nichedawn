import { expect, test } from "bun:test";
import { isAppLink, isExternal } from "../links";

const here = { origin: "https://a.test", pathname: "/terms", search: "?x=1" };
const link = (over: Partial<Parameters<typeof isAppLink>[0]> = {}) =>
  ({ origin: "https://a.test", pathname: "/week", search: "", hash: "", target: "", download: false, modified: false, ...over });
const SERVER = /^\/(api|data)(\/|$)/;

test("pages inside the site are the router's", () => {
  expect(isAppLink(link(), here, SERVER)).toBe(true);
  expect(isAppLink(link({ pathname: "/day/2026-12-20" }), here, SERVER)).toBe(true);
  expect(isAppLink(link({ pathname: "/terms", search: "?x=2" }), here, SERVER)).toBe(true);
  // an anchor on another page still moves pages
  expect(isAppLink(link({ hash: "#top" }), here, SERVER)).toBe(true);
});

test("everything else is the browser's", () => {
  expect(isAppLink(link({ origin: "https://b.test" }), here, SERVER)).toBe(false);
  expect(isAppLink(link({ target: "_blank" }), here, SERVER)).toBe(false);
  expect(isAppLink(link({ download: true }), here, SERVER)).toBe(false);
  expect(isAppLink(link({ modified: true }), here, SERVER)).toBe(false);
  expect(isAppLink(link({ pathname: "/terms", search: "?x=1", hash: "#t" }), here, SERVER)).toBe(false);
  expect(isAppLink(link({ pathname: "/api/items" }), here, SERVER)).toBe(false);
  expect(isAppLink(link({ pathname: "/data" }), here, SERVER)).toBe(false);
  expect(isAppLink(link({ pathname: "/runs/x/report.csv" }), here, SERVER)).toBe(false);
  // a page whose name only starts like a server path is still a page
  expect(isAppLink(link({ pathname: "/database" }), here, SERVER)).toBe(true);
});

test("outside links", () => {
  const o = "https://a.test";
  expect(isExternal("https://b.test/x", o)).toBe(true);
  expect(isExternal("/x", o)).toBe(false);
  expect(isExternal("mailto:a@b.c", o)).toBe(false);
});
