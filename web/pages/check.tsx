/** /check?t=: type a term, get the scan's verdict for it now. */
import type { CheckResult } from "../../src/live";
import { Fragment, isAbort, setQuery } from "../../lean";
import { BriefView } from "../components/brief";
import { plural } from "../components/ui";
import { fmt, q, request, show, title } from "../lib/site";

/** /check: type a term, get the scan's verdict for it now. The term lives in the address (?t=). */
export default async function checkPage() {
  const t0 = new URLSearchParams(location.search).get("t") ?? "";
  title("Check a term");
  const input = <input type="search" id="ct" name="t" maxlength="60" placeholder="claude export" required value={t0} style="flex:1;min-width:12rem" /> as HTMLInputElement;
  const out = <div id="cr" aria-live="polite"></div> as HTMLElement;
  const submit = (e: Event) => {
    e.preventDefault();
    const term = input.value.trim();
    if (!term) return;
    setQuery({ t: term });
    void run(term);
  };
  show(
    <h1>Check a term</h1>,
    <form class="fbar" id="cf" onSubmit={submit}><label for="ct">Term</label>{input}<button type="submit">Check</button></form>,
    out,
  );

  async function run(term: string) {
    out.replaceChildren(<p class="loading">Reading the store… this can take a few seconds the first time a term is checked.</p>);
    let r: CheckResult & { error?: string };
    try {
      r = await (await request(`/api/check?term=${q(term)}`)).json();
    } catch (e) {
      if (isAbort(e)) return;
      return void out.replaceChildren(<p class="err">The check failed: {String(e)}</p>);
    }
    if (r.error) return void out.replaceChildren(<p class="err">{r.error}</p>);
    const notes: string[] = [];
    if (r.partial) notes.push(`A first look only: ${fmt(r.counted)} of ${fmt(r.matched)} matching extensions were counted${r.failed ? ` (${r.failed} pages could not be read)` : ""}. A broad term needs more words.`);
    if (r.busy) notes.push("The store is limiting how fast we can read it, so these numbers are from the scan's last reading of each extension.");
    if (r.capped) notes.push("All the store pages we read in a day are read, so these numbers are from the scan's last reading of each extension.");
    notes.push(`Name list of ${r.day || "n/a"}; ${fmt(r.read)} store ${plural(r.read, "page")} read now.`);
    out.replaceChildren(Fragment({ children: [notes.map((n) => <p class="meta">{n}</p>), <BriefView b={r.brief} fate={r.fate} store={r.store} few={r.few} />] }));
  }

  if (t0) void run(t0);
  else input.focus();
}
