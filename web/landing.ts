/**
 * The landing page's script (web/landing/index.html, served at /). The page is plain HTML; this only makes its
 * theme button and language menu work, and puts it through the Chinese phrase table when 中文 is the choice.
 */
import { themeButton, watchExternal } from "../lean";
import { EXTERNAL_REL } from "./lib/links";
import { bindLangButton, startI18n } from "./shell/i18n";

const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
// the side panel in its frame (the extension's own page) takes the theme chosen here
const framed = () => document.querySelectorAll<HTMLIFrameElement>("iframe.lppanel");
themeButton(document.getElementById("theme"), (t) => {
  if (bar) bar.content = t === "dark" ? "#0c0c0c" : "#ffffff";
  framed().forEach((f) => { try { f.contentDocument!.documentElement.dataset.theme = t; } catch { /* not loaded yet: it reads the choice itself */ } });
});
watchExternal(EXTERNAL_REL);

// An extension icon Google no longer has: keep the grey tile, drop the broken-image mark.
const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const blank = (img: unknown) => { if (img instanceof HTMLImageElement && img.classList.contains("ico") && img.src !== BLANK) img.src = BLANK; };
document.addEventListener("error", (e) => blank(e.target), true);
// one that failed before this script ran
document.querySelectorAll<HTMLImageElement>("img.ico").forEach((img) => { if (img.complete && !img.naturalWidth) blank(img); });

bindLangButton(document.getElementById("lang")!);
startI18n();
