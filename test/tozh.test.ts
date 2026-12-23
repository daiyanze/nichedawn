// A page's HTML in Chinese without a browser (src/tozh.ts), and the landing page at /zh.
import { expect, test } from "bun:test";
import { landingHtml, landingZh } from "../src/landing";
import { toZh } from "../src/tozh";

test("words, attributes and links; what is marked as not to translate stays", () => {
  expect(toZh('<p title="Track record"> Track record </p>')).toBe('<p title="战绩"> 战绩 </p>');
  for (const keep of ['<b translate="no">Track record</b>', "<code>Track record</code>", "<script>Track record</script>", "<!--Track record-->"]) expect(toZh(keep)).toBe(keep);
  expect(toZh('<a href="/manual/verdict">Nobody knows this</a>')).toBe('<a href="/manual/zh/verdict">Nobody knows this</a>');
});

test("an element known as a whole keeps the address of its links", () => {
  const to = toZh('<p class="sub">From the scan of <a href="/app/day/2026-12-22">2026-12-22</a></p>');
  expect(to).toContain('href="/app/day/2026-12-22"');
  expect(to).not.toContain("From");
});

test("the landing page in Chinese has its own address and a Chinese head", async () => {
  const page = landingZh(landingHtml(await Bun.file("web/landing/index.html").text(), null));
  expect(page).toContain('<html lang="zh-CN" class="i18n" data-lang="zh">');
  expect(page).toContain('<link rel="canonical" href="{origin}/zh">');
  expect(page).toContain('property="og:url" content="{origin}/zh"');
  expect(page).toContain('property="og:image" content="{origin}/icons/share-zh.png"');
  expect(page).toContain('hreflang="en" href="{origin}/"');
  expect(/<title>([^<]+)/.exec(page)![1]).toMatch(/[一-龥]/);
  expect(/name="description" content="([^"]+)/.exec(page)![1]).toMatch(/[一-龥]/);
});
