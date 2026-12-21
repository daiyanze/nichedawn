/**
 * The way into the installed app: a word at the end of the foot of the rail. In Chrome and Edge it opens the browser's own
 * install box; in a browser that has no such box (Safari, Firefox) or has not offered one, it opens the steps
 * for that browser instead. It is gone once the site runs as an app, and for good once it is turned off.
 */
import { kept, toast } from "../../lean";
import { browserOf, STEPS } from "../lib/steps";

type InstallEvent = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

export function startInstall() {
  const btn = document.getElementById("install") as HTMLButtonElement | null;
  if (!btn) return;
  const asApp = matchMedia("(display-mode: standalone), (display-mode: window-controls-overlay), (display-mode: minimal-ui)").matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  let off = false;
  off = kept.get("install") === "off";
  if (asApp || off) return;
  btn.hidden = false;
  btn.title = "Install app";

  let offer: InstallEvent | null = null;
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); offer = e as InstallEvent; });
  addEventListener("appinstalled", () => { btn.hidden = true; how.hidePopover(); toast("Installed"); });

  const kind = browserOf(navigator.userAgent, navigator.maxTouchPoints), steps = STEPS[kind];
  const how = document.createElement("div");
  how.id = "installhow";
  how.className = "howto";
  how.popover = "auto";
  how.innerHTML = `<h2>Install Nichedawn</h2><p>Runs in its own window, like any other app</p>${steps.length
    ? `<ol>${steps.map((s) => `<li>${s}</li>`).join("")}</ol>`
    : "<p>This browser cannot install a site as an app</p><p>Open Nichedawn in Chrome, Edge or Safari</p>"}<button type="button" class="linkbtn">Don't show this again</button>`;
  document.body.append(how);
  how.querySelector("button")!.onclick = () => {
    kept.set("install", "off");
    how.hidePopover();
    btn.hidden = true;
  };

  btn.onclick = async () => {
    if (offer) {
      const e = offer;
      offer = null; // the browser lets an offer be used once
      await e.prompt();
      if ((await e.userChoice).outcome === "accepted") btn.hidden = true;
      return;
    }
    // above the word, its right edge on the word's, inside the window
    const r = btn.getBoundingClientRect();
    // called from the palette while the foot is out of sight (the rail folded): the corner the foot would be in
    const seen = r.width > 0;
    how.style.left = `${seen ? Math.max(8, Math.min(r.right - 280, innerWidth - 288)) : 16}px`;
    how.style.bottom = `${seen ? Math.max(8, innerHeight - r.top + 6) : 16}px`;
    how.togglePopover();
  };
}
