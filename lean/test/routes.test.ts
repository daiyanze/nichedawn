import { expect, test } from "bun:test";
import { matchRoute } from "../routes";

const routes = [
  { pattern: "/", page: "home" },
  { pattern: "/day/:day(\\d{4}-\\d\\d-\\d\\d)", page: "day" },
  { pattern: "/u/:name", page: "user" },
  { pattern: "/a.b", page: "dot" },
  { pattern: "/terms", page: "terms" },
];

test("exact paths, a trailing slash, and nothing else", () => {
  expect(matchRoute(routes, "/")?.page).toBe("home");
  expect(matchRoute(routes, "/terms")?.page).toBe("terms");
  expect(matchRoute(routes, "/terms/")?.page).toBe("terms");
  expect(matchRoute(routes, "/termsx")).toBeNull();
  expect(matchRoute(routes, "/axb")).toBeNull();
  expect(matchRoute(routes, "/a.b")?.page).toBe("dot");
});

test("named parts, with and without a pattern, decoded", () => {
  expect(matchRoute(routes, "/day/2026-12-20")).toEqual({ page: "day", params: { day: "2026-12-20" } });
  expect(matchRoute(routes, "/day/latest")).toBeNull();
  expect(matchRoute(routes, "/u/J%C3%BCrgen")?.params.name).toBe("Jürgen");
  expect(matchRoute(routes, "/u/a/b")).toBeNull();
  expect(matchRoute(routes, "/u/%E0%A4%A")?.params.name).toBe("%E0%A4%A");
});
