/**
 * The page for an address that names nothing. A browser gets it with status 404 wherever the Worker has nothing to show:
 * in the blog's page frame outside the app, and inside the app as the app's own page (web/components/lost.tsx). Scripts,
 * feed readers and the API go on getting a plain "Not found".
 *
 * An address under /app that no page file answers is a 404 too. So is all of /app/admin, for administrators as well: an
 * answer that differed there would tell anybody that there is something. The app draws the admin pages all the same.
 */
import { html, raw } from "../lean/html";
import { matchRoute } from "../lean/routes";
import { page, type BlogLang } from "./blog";
import { APP } from "./config";
import { LOST, lostArt } from "./lostart";
import { zh } from "../web/shell/zh";

declare const __PAGES__: string[];

const WORDS = { ...LOST, home: "Back to the home page", app: "Open today's data" };

/** Addresses the app rewrites before it looks for their page (web/app.ts). */
const REWRITTEN = ["/trends"];
/** Is there a page of the app at this address, as far as anybody may know? Without the build's list (tests) every address counts as one. */
export function isAppPage(pathname: string, pages: string[] | null = typeof __PAGES__ === "undefined" ? null : __PAGES__): boolean {
  const path = pathname.slice(APP.length) || "/";
  if (/^\/admin(\/|$)/.test(path)) return false;
  return !pages || !!matchRoute([...pages, ...REWRITTEN].map((pattern) => ({ pattern, page: true })), path);
}

/** What the build writes, by its place under public/lost/: the page in each language. */
export function lostFiles(tpl: string, landing: string): Record<string, string> {
  const one = (lang: BlogLang) => {
    const say = (k: keyof typeof WORDS) => (lang === "zh" && zh(WORDS[k])) || WORDS[k], home = lang === "zh" ? "/zh" : "/";
    return page(tpl, landing, {
      lang, path: "/404", lost: true, title: `${say("title")} | Nichedawn`, description: say("lede"), alternates: { en: "/", zh: "/zh" }, head: html`<meta name="robots" content="noindex">`,
      main: html`<div class="lost">${raw(lostArt())}<h1>${say("heading")}</h1><p>${say("lede")}</p><p class="lostgo"><a class="btn cta big" href="${home}">${say("home")}</a><a class="btn big" href="${APP}">${say("app")}</a></p></div>`,
    });
  };
  return { "en.txt": one("en"), "zh.txt": one("zh") };
}

/** The file for an address that names nothing: Chinese below a Chinese address. */
export const lostFile = (pathname: string) => `/lost/${pathname.split("/").includes("zh") ? "zh" : "en"}.txt`;

/** Is this answer a "Not found" that a person in a browser would be left with? */
export function wantsLostPage(req: Request, res: Response): boolean {
  if (res.status !== 404 || (req.method !== "GET" && req.method !== "HEAD") || !(req.headers.get("Accept") ?? "").includes("text/html")) return false;
  return !/^\/(api|data)\//.test(new URL(req.url).pathname) && !/json|html/.test(res.headers.get("Content-Type") ?? "");
}
