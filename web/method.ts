/** Draws the Method page from web/methodtext.ts, in the language the visitor chose. */
import { lang } from "./i18n";
import { app } from "./site";
import { methodSections } from "./methodtext";

export function methodPage() {
  const zh = lang === "zh";
  document.title = `${zh ? "方法" : "Method"} | Nichedawn`;
  app.innerHTML = `<div translate="no"><div class="phead"><h1>${zh ? "方法" : "Method"}</h1></div>
${methodSections(lang).map(([id, title, html]) => `<section class="method" id="${id}"><h2>${title}</h2>${html}</section>`).join("")}</div>`;
}
