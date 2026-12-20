import { expect, test } from "bun:test";
import { fromQuery, toQuery } from "../forms";

test("values to the address and back", () => {
  const q = toQuery({ q: "ai tools", tags: ["a", "b"], big: true, off: false, empty: "" });
  expect(q).toBe("q=ai+tools&tags=a&tags=b&big=1");
  expect(fromQuery("?" + q, ["tags"])).toEqual({ q: "ai tools", tags: ["a", "b"], big: "1" });
  expect(fromQuery("?tags=a", ["tags"])).toEqual({ tags: ["a"] });
});
