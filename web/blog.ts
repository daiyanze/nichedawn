/**
 * The blog's script (src/blog.ts makes the pages, served at /blog). A page is plain HTML in its own language, at its
 * own address; this only makes the theme button and the language menu work.
 */
import { themeButton, watchExternal } from "../lean";
import { EXTERNAL_REL } from "./lib/links";
import { bindLangButton, type Lang } from "./shell/i18n";
import { zh } from "./shell/zh";

const here: Lang = document.documentElement.lang === "zh-CN" ? "zh" : "en";
const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]'), theme = document.getElementById("theme")!;
themeButton(theme, (t) => {
  if (bar) bar.content = t === "dark" ? "#0c0c0c" : "#ffffff";
  const label = theme.getAttribute("aria-label");
  if (here === "zh" && label) theme.setAttribute("aria-label", zh(label) ?? label);
});
watchExternal(EXTERNAL_REL);

// the other language is another address: the same post there, or the list when it is not translated
const goto = JSON.parse(document.body.dataset.goto!) as Record<Lang, string>;
bindLangButton(document.getElementById("lang")!, here, (l) => location.assign(goto[l]));
