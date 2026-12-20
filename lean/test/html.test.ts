import { expect, test } from "bun:test";
import { esc, html, raw } from "../html";

test("esc escapes the five characters", () => {
  expect(esc(`<a href="x">Tom & 'Jo'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jo&#39;&lt;/a&gt;");
  expect(esc(null)).toBe("");
  expect(esc(3)).toBe("3");
});

test("html escapes values, keeps raw and nested html, joins arrays, drops empties", () => {
  const name = "<script>";
  const items = ["a", "<b>"].map((x) => html`<li>${x}</li>`);
  const out = html`<p>${name}${raw("<i>ok</i>")}${false}${null}${undefined}</p><ul>${items}</ul>${0}`;
  expect(String(out)).toBe("<p>&lt;script&gt;<i>ok</i></p><ul><li>a</li><li>&lt;b&gt;</li></ul>0");
});
