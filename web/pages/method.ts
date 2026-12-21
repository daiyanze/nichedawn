/** Draws the Method page from web/lib/methodtext.ts, in the language the visitor chose. */
import { lang } from "../shell/i18n";
import { app } from "../lib/site";
import { methodSections } from "../lib/methodtext";

export default function methodPage() {
  const zh = lang === "zh";
  document.title = `${zh ? "方法" : "Method"} | Nichedawn`;
  app.innerHTML = `<div translate="no"><div class="phead"><h1>${zh ? "方法" : "Method"}</h1></div>
${methodSections(lang).map(([id, title, html]) => `<section class="method" id="${id}"><h2>${title}</h2>${html}</section>`).join("")}</div>`;
  // a link to one section (the footer's "Corrections and removal"): once the router has put the page at the top
  const to = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (to) requestAnimationFrame(() => to.scrollIntoView({ block: "start" }));
}
