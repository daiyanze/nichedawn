// The picture shown with a shared link: the files are there, at the size the pages say.
import { expect, test } from "bun:test";
import { landingHtml } from "../src/landing";
import { SHARE_IMAGE, shareHead } from "../src/share";

test("each language has its picture, 1200x630", async () => {
  for (const { path } of Object.values(SHARE_IMAGE)) {
    const png = new DataView(await Bun.file(`web${path}`).arrayBuffer());
    expect([png.getUint32(16), png.getUint32(20)], path).toEqual([1200, 630]);
  }
});

test("the landing page names it, with or without a scan", async () => {
  const page = landingHtml(await Bun.file("web/landing/index.html").text(), null);
  expect(page).toContain(shareHead("en", "{origin}").value);
  expect(page).not.toContain("{{share}}");
});
