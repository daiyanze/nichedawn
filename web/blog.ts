/**
 * The blog's script (src/blog.ts makes the pages, served at /blog). A page is plain HTML in its own language, at its
 * own address; this only makes the theme button and the language menu work, and puts whoever sponsors the blog under a post.
 */
import type { SponsorsNow } from "../src/me";
import { render, themeButton, watchExternal } from "../lean";
import { countSeen, SponsorEnd } from "./components/sponsor";
import { EXTERNAL_REL } from "./lib/links";
import { bindBarMenu } from "./shell/barmenu";
import { startTopUp } from "./lib/topup";
import { bindLangButton, lang, startI18n, type Lang } from "./shell/i18n";
import { zh } from "./shell/zh";

// the page for an address that names nothing (src/lost.ts) is English at most addresses, so there the language chosen before counts
const lost = !!document.querySelector(".lost");
const here: Lang = document.documentElement.lang === "zh-CN" || (lost && lang === "zh") ? "zh" : "en";
if (lost) startI18n();
const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]'), theme = document.getElementById("theme")!;
themeButton(theme, (t) => {
  if (bar) bar.content = t === "dark" ? "#0c0c0c" : "#ffffff";
  const label = theme.getAttribute("aria-label");
  if (here === "zh" && label) theme.setAttribute("aria-label", zh(label) ?? label);
});
watchExternal(EXTERNAL_REL);
startTopUp();

// the other language is another address: the same post there, or the list when it is not translated
const goto = JSON.parse(document.body.dataset.goto!) as Record<Lang, string>;
bindLangButton(document.getElementById("lang")!, here, (l) => location.assign(goto[l]));
bindBarMenu(document.getElementById("barmenu"));

// under a post: whoever sponsors the blog, once the post itself is there. With nobody the place stays empty.
const under = document.getElementById("postad");
if (under) void fetch("/api/sponsor").then((r) => (r.ok ? (r.json() as Promise<SponsorsNow>) : null)).catch(() => null).then((now) => {
  const w = now?.shown.blog;
  if (w) render(under, () => { const at = SponsorEnd({ w, l: here }) as HTMLElement; countSeen(at, w.id, "blog"); return at; });
});
