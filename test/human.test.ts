// The check for robots before a login code is mailed: Turnstile is answered here.
import { expect, test } from "bun:test";
import type { Me } from "../src/me";
import { site } from "./help/site";

const KEYS = { TURNSTILE_KEY: "site-key", TURNSTILE_SECRET: "secret-key" };
/** A site with the check on, whose Turnstile gives this answer. */
function checked(answer: () => Response, over = KEYS as Partial<typeof KEYS>) {
  const s = site(over), asked: unknown[] = [];
  globalThis.fetch = (async (_: string, init: RequestInit) => { asked.push(JSON.parse(String(init.body))); return answer(); }) as unknown as typeof fetch;
  const b = s.browser();
  return { ...s, asked, b, code: (human?: unknown) => b.ask("/api/auth/code", { body: { email: "a@x.test", human } }) };
}
const no = (...why: string[]) => () => Response.json({ success: false, "error-codes": why });

test("a code goes out for a token that holds", async () => {
  const s = checked(() => Response.json({ success: true }));
  expect((await s.b.json<Me>("/api/me")).human).toBe("site-key");
  expect((await s.code("tok")).status).toBe(200);
  expect(s.asked).toEqual([{ secret: "secret-key", response: "tok" }]);
  expect(s.mails).toHaveLength(1);
});
test("none without a token, or for one that does not hold; and it takes nothing from the day's codes", async () => {
  const s = checked(no("timeout-or-duplicate"));
  for (const t of [undefined, "", 5, "x".repeat(2049), "used"]) expect((await s.code(t)).status).toBe(403);
  expect(s.asked).toHaveLength(1);
  expect(s.mails).toHaveLength(0);
  expect(s.rows("SELECT * FROM codes")).toHaveLength(0);
});
test("trouble at Turnstile, or a wrong key, locks nobody out", async () => {
  for (const answer of [no("invalid-input-secret"), no("internal-error"), () => new Response("down", { status: 502 }), () => { throw new Error("no connection"); }]) expect((await checked(answer).code("tok")).status).toBe(200);
});
test("off while a key is missing", async () => {
  const s = checked(no("bad-request"), { TURNSTILE_KEY: "site-key" });
  expect((await s.b.json<Me>("/api/me")).human).toBeUndefined();
  expect((await s.code()).status).toBe(200);
  expect(s.asked).toHaveLength(0);
});
