/** /check?t=: type a term, get the scan's verdict for it now. */
import type { CheckResult } from "../../src/live";
import { bindBrief, briefHtml } from "../components/brief";
import { plural } from "../components/ui";
import { app, esc, fmt, q, title } from "../lib/site";

/** /check: type a term, get the scan's verdict for it now. The term lives in the address (?t=). */
export default async function checkPage() {
  const t0 = new URLSearchParams(location.search).get("t") ?? "";
  title("Check a term");
  app.innerHTML = `<h1>Check a term</h1>
<form class="fbar" id="cf"><label for="ct">Term</label><input type="search" id="ct" name="t" maxlength="60" placeholder="claude export" required value="${esc(t0)}" style="flex:1;min-width:12rem">
<button type="submit">Check</button></form><div id="cr" aria-live="polite"></div>`;
  const out = document.getElementById("cr")!, input = document.getElementById("ct") as HTMLInputElement;

  async function run(term: string) {
    out.innerHTML = `<p class="loading">Reading the store… this can take a few seconds the first time a term is checked.</p>`;
    let r: CheckResult & { error?: string };
    try {
      r = await (await fetch(`/api/check?term=${q(term)}`)).json();
    } catch (e) {
      return void (out.innerHTML = `<p class="err">The check failed: ${esc(e)}</p>`);
    }
    if (r.error) return void (out.innerHTML = `<p class="err">${esc(r.error)}</p>`);
    const notes: string[] = [];
    if (r.partial) notes.push(`A first look only: ${fmt(r.counted)} of ${fmt(r.matched)} matching extensions were counted${r.failed ? ` (${r.failed} pages could not be read)` : ""}. A broad term needs more words.`);
    if (r.busy) notes.push("The store is limiting how fast we can read it, so these numbers are from the scan's last reading of each extension.");
    notes.push(`Name list of ${esc(r.day || "n/a")}; ${fmt(r.read)} store ${plural(r.read, "page")} read now.`);
    out.innerHTML = `${notes.map((n) => `<p class="meta">${n}</p>`).join("")}${briefHtml(r.brief, { esc, fmt })}`;
    bindBrief(out, r.brief);
  }

  (document.getElementById("cf") as HTMLFormElement).onsubmit = (e) => {
    e.preventDefault();
    const term = input.value.trim();
    if (!term) return;
    history.replaceState(null, "", `/check?t=${q(term)}`);
    void run(term);
  };
  if (t0) void run(t0);
  else input.focus();
}
