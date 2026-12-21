import { expect, test } from "bun:test";
import { routeOf, routesModule, sortRoutes } from "../fsroutes";
import { matchRoute, type Route } from "../routes";

test("a file's path is its address", () => {
  expect(routeOf("index.ts")).toBe("/");
  expect(routeOf("terms.ts")).toBe("/terms");
  expect(routeOf("docs/index.ts")).toBe("/docs");
  expect(routeOf("day/[day].ts")).toBe("/day/:day");
  expect(routeOf("files/[...path].ts")).toBe("/files/:path(.*)");
  expect(routeOf("_parts.ts")).toBeNull();
  expect(routeOf("day/_chart.ts")).toBeNull();
  expect(routeOf("terms.test.ts")).toBeNull();
  expect(() => routeOf("day/[day.ts")).toThrow();
});

test("fixed names win over params, params over catch-alls, whatever the names sort to", () => {
  const order = sortRoutes(["/:rest(.*)", "/day/:day", "/day/latest", "/", "/about", "/:slug"].map((route) => ({ route }))).map((r) => r.route);
  expect(order).toEqual(["/", "/about", "/day/latest", "/day/:day", "/:slug", "/:rest(.*)"]);
  const routes: Route<string>[] = order.map((pattern) => ({ pattern, page: pattern }));
  expect(matchRoute(routes, "/day/latest")?.page).toBe("/day/latest");
  expect(matchRoute(routes, "/day/2026-12-21")?.params).toEqual({ day: "2026-12-21" });
  expect(matchRoute(routes, "/a/b/c")?.params).toEqual({ rest: "a/b/c" });
});

test("the module lists every page once, and two files for one address fail", () => {
  const src = routesModule(["index.ts", "day/[day].ts", "_x.ts"], "./pages", "../lean");
  expect(src).toContain(`["/", pageRoute(() => import("./pages/index"))]`);
  expect(src).toContain(`["/day/:day", pageRoute(() => import("./pages/day/[day]"))]`);
  expect(src).not.toContain("_x");
  expect(() => routesModule(["docs.ts", "docs/index.ts"], "./pages", "../lean")).toThrow(/both \/docs/);
});
