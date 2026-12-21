/**
 * The landing page's script (web/landing/index.html, served at /). The page is plain HTML; this only makes its
 * theme button and language menu work, and puts it through the Chinese phrase table when 中文 is the choice.
 */
import { themeButton, watchExternal } from "../lean";
import { EXTERNAL_REL } from "./lib/links";
import { bindLangButton, startI18n } from "./shell/i18n";

const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
themeButton(document.getElementById("theme"), (t) => { if (bar) bar.content = t === "dark" ? "#0c0c0c" : "#ffffff"; });
watchExternal(EXTERNAL_REL);

// An extension icon Google no longer has: keep the grey tile, drop the broken-image mark.
const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const blank = (img: unknown) => { if (img instanceof HTMLImageElement && img.classList.contains("ico") && img.src !== BLANK) img.src = BLANK; };
document.addEventListener("error", (e) => blank(e.target), true);
// one that failed before this script ran
document.querySelectorAll<HTMLImageElement>("img.ico").forEach((img) => { if (img.complete && !img.naturalWidth) blank(img); });

bindLangButton(document.getElementById("lang")!);
startI18n();

// ---------------------------------------------------------------- motion

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A number counts up to its value the first time it is seen. */
function countUp(el: HTMLElement) {
  const to = Number((el.textContent ?? "").replace(/,/g, ""));
  if (!to || calm) return;
  const t0 = performance.now(), ms = 1100;
  const step = (now: number) => {
    const k = Math.min(1, (now - t0) / ms), v = Math.round(to * (1 - Math.pow(1 - k, 3)));
    el.textContent = v.toLocaleString("en-US");
    if (k < 1) requestAnimationFrame(step);
  };
  el.textContent = "0";
  requestAnimationFrame(step);
}

// Sections come in as they are scrolled to, and their numbers count up; the page is whole without this script.
const seen = new IntersectionObserver((list) => {
  for (const e of list) {
    if (!e.isIntersecting) continue;
    seen.unobserve(e.target);
    e.target.classList.add("in");
    if (e.target instanceof HTMLElement && e.target.matches("b")) countUp(e.target);
  }
}, { threshold: 0.2 });
document.querySelectorAll(".rv, .lpstat b, b[data-count]").forEach((el) => seen.observe(el));
