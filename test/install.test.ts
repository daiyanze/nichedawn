import { expect, test } from "bun:test";
import { browserOf, STEPS } from "../web/lib/steps";
import { zh } from "../web/shell/zh";

const UA = {
  chrome: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
  edge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
  safari: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1",
  firefox: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0",
};

test("each browser gets its own install steps", () => {
  expect(browserOf(UA.chrome)).toBe("chrome");
  expect(browserOf(UA.edge)).toBe("edge");
  expect(browserOf(UA.safari)).toBe("safari");
  expect(browserOf(UA.iphone)).toBe("ios");
  // an iPad says it is a Mac; its touch screen gives it away
  expect(browserOf(UA.safari, 5)).toBe("ios");
  expect(browserOf(UA.firefox)).toBe("other");
  expect(STEPS.other).toEqual([]);
});

test("every install line has its 中文", () => {
  for (const s of [...Object.values(STEPS).flat(), "Install app", "Install Nichedawn", "Don't show this again", "Installed"]) expect(zh(s), s).not.toBeNull();
});
