/**
 * Light and dark. The choice is kept in localStorage ("theme"); with nothing kept, the page follows the system
 * and keeps following it. The theme lives on <html data-theme="light|dark">: write the CSS for both.
 *
 * Put THEME_BOOT in a <script> in <head>, before the stylesheet, so the first paint already has the right theme.
 */
import { kept } from "./dom";

export const THEME_BOOT = `(function(){var s=null;try{s=localStorage.getItem("theme")}catch(e){}document.documentElement.dataset.theme=s==="dark"||s==="light"?s:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"})()`;

/**
 * Makes btn flip the theme. onChange runs after every change, with the new theme (to recolour
 * <meta name="theme-color">, a chart). Returns the flip, for a shortcut or a palette action.
 */
export function themeButton(btn: HTMLElement | null, onChange?: (theme: "light" | "dark") => void) {
  const root = document.documentElement;
  const now = () => (root.dataset.theme === "dark" ? "dark" : "light");

  const label = () => btn?.setAttribute("aria-label", `Switch to ${now() === "dark" ? "light" : "dark"} theme`);
  const set = (t: "light" | "dark") => { root.dataset.theme = t; label(); onChange?.(t); };
  const flip = () => {
    set(now() === "dark" ? "light" : "dark");
    kept.set("theme", now());
  };
  if (btn) btn.onclick = flip;
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => { if (!kept.get("theme")) set(e.matches ? "dark" : "light"); });
  label();
  onChange?.(now());
  return flip;
}
