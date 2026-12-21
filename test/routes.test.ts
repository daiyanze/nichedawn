import { expect, test } from "bun:test";
import { buildRoutes } from "../lean/fsroutes";

// the build writes it again anyway; this catches a page added without `bun run routes`, before the type check does
test("web/routes.gen.ts matches the files in web/pages", async () => {
  expect(await Bun.file("web/routes.gen.ts").text()).toBe(await buildRoutes("web/pages", "web/routes.gen.ts", "lean"));
});
