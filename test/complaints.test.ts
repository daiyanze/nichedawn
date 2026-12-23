import { expect, test } from "bun:test";
import { complaintsPrompt } from "../src/complaints";
import { zh } from "../web/shell/zh";

const x = { name: "Tab Sorter", url: "https://chromewebstore.google.com/detail/x/abc/reviews" };

test("the prompt names the extension and where the reviews are from, and ends where they go", () => {
  for (const lang of ["en", "zh"] as const) {
    const p = complaintsPrompt(x, lang);
    expect(p).toContain(x.name);
    expect(p).toContain(x.url);
    expect(p.trimEnd()).toEndWith(lang === "zh" ? "评论：" : "Reviews:");
  }
  expect(complaintsPrompt(x)).toBe(complaintsPrompt(x, "en"));
});

test("the block on the extension page reads in Chinese", () => {
  expect(zh("Read bad reviews")).toBe("看差评");
  expect(zh("What people complain about")).toBe("用户在抱怨什么");
});
