/** Cloudflare Turnstile in the browser: a token that says a person is here (src/human.ts checks it). Its script comes only when somebody is about to ask for a code, and it shows itself only to those it is not sure about. */
import { lang } from "../shell/i18n";
import { me } from "./me";

interface Turnstile { render(box: HTMLElement, o: Record<string, unknown>): string; remove(id: string): void }
declare global { interface Window { turnstile?: Turnstile } }

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit", PATIENCE = 15_000;
const FAILED = "The check for robots did not work. Try again, or log in another way.";

let script: Promise<Turnstile> | null = null;
const load = () => (script ??= new Promise<Turnstile>((ok, no) => {
  const tag = document.createElement("script"), fail = () => { script = null; tag.remove(); no(new Error(FAILED)); }, late = setTimeout(fail, PATIENCE);
  tag.src = SCRIPT;
  tag.onerror = () => { clearTimeout(late); fail(); };
  tag.onload = () => { clearTimeout(late); if (window.turnstile) ok(window.turnstile); else fail(); };
  document.head.append(tag);
}));

/** Fetches the script ahead, so that the button does not wait for it. */
export const warmUp = () => { if (me.peek().human) load().catch(() => {}); };

/** A new token, or undefined where the site does not ask for one. `box` is where the check shows itself, with the class "on" while it does. */
export async function human(box: HTMLElement): Promise<string | undefined> {
  const sitekey = me.peek().human;
  if (!sitekey) return undefined;
  const t = await load();
  let id: string | undefined;
  try {
    return await new Promise<string>((ok, no) => {
      const fail = () => { no(new Error(FAILED)); return true; };
      id = t.render(box, {
        sitekey, action: "code", appearance: "interaction-only", size: box.clientWidth < 300 ? "compact" : "flexible", retry: "never", language: lang === "zh" ? "zh-cn" : "en", theme: document.documentElement.dataset.theme === "dark" ? "dark" : "light",
        callback: ok, "error-callback": fail, "timeout-callback": fail, "unsupported-callback": fail,
        "before-interactive-callback": () => box.classList.add("on"),
      });
    });
  } finally {
    box.classList.remove("on");
    if (id) t.remove(id);
  }
}
