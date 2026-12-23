/** /admin/wins: extensions people sent in for the Wins page, one at a time. ?id= is the one open. */
import type { AdminWin, AdminWinDone, AdminWins } from "../../../src/me";
import { action, computed, For, setQuery, signal, type PageCtx } from "../../../lean";
import { Chip, VerdictChip } from "../../components/ui";
import { storePage } from "../../lib/links";
import { winReplyFor } from "../../lib/replies";
import { data, fmt, load, q, send, show, title } from "../../lib/site";
import { ago } from "../../lib/when";
import { readWaiting } from "../../shell/admin";

type Act = "show" | "decline";
const ENDED = { shown: "On the page", declined: "Not shown" } as const;

export default async function adminWinsPage(ctx: PageCtx) {
  title("Wins");
  const page = signal(await load<AdminWins>("/api/admin/wins")), picked = signal<string | null>(ctx.query.get("id"));
  const problem = signal<string | null>(null); // why the last mail did not go out
  const pick = (id: string | null) => { problem.value = null; picked.value = id; setQuery({ id: id ?? "" }); };
  const open = computed(() => page.value.list.filter((w) => w.state === "open").length);

  const One = ({ w }: { w: AdminWin }) => {
    const act = signal<Act>(w.state === "shown" ? "decline" : "show"), sure = signal(false), first = winReplyFor(w, act.peek(), w.state === "shown"), text = signal(first);
    const box = <textarea id="adreply" rows="8" maxlength="2000" placeholder={w.state === "shown" ? "Say why it comes down" : ""} value={first} onInput={(e: Event) => { text.value = (e.target as HTMLTextAreaElement).value; }}></textarea> as HTMLTextAreaElement;
    // a mail that was changed by hand stays when the other way out is picked
    const choose = (a: Act) => { if (text.peek() === winReplyFor(w, act.peek(), false)) box.value = text.value = winReplyFor(w, a, false); act.value = a; };
    const end = action((what: Act) => send<AdminWinDone>(`/api/admin/win-${what}`, { id: w.id, reply: text.peek() }), { done: (d) => { data.clear(); problem.value = d.error; page.value = { list: d.list }; void readWaiting(); } });
    const early = w.launched && w.launched < w.found;
    return (
      <>
        <button type="button" class="linkbtn adclose" onClick={() => pick(null)}>All entries</button>
        <h2 translate="no">{w.name}</h2>
        <p class="meta">{`Sent in ${ago(w.at)}`}</p>
        {w.words && <blockquote class="adquote" translate="no">{w.words}</blockquote>}
        <dl class="adfacts">
          <div><dt>Term</dt><dd><a href={`/term?t=${q(w.term)}`} translate="no">{w.term}</a></dd></div>
          <div><dt>Term first checked here</dt><dd>{w.found}</dd></div>
          {w.said && <div><dt>Our call before the launch</dt><dd><VerdictChip v={w.said} /></dd></div>}
          <div><dt>Launched</dt><dd>{w.launched ?? "Not known"}</dd></div>
          <div><dt>Users</dt><dd>{w.users === null ? "Not known" : fmt(w.users)}</dd></div>
          {w.by && <div><dt>Name to show</dt><dd translate="no">{w.by}</dd></div>}
          {w.site && <div><dt>Website</dt><dd><a href={w.site} translate="no">{w.site}</a></dd></div>}
        </dl>
        {early && <p><span class="chipst u-odd"><i></i>It launched before the scan first checked the term</span></p>}
        <h3>Is it theirs?</h3>
        <dl class="adfacts"><div><dt>From</dt><dd translate="no">{w.email}</dd></div></dl>
        {w.proof && <blockquote class="adquote" translate="no">{w.proof}</blockquote>}
        <p class="acts"><a class="btn" href={storePage(w.item)}>Open the store page</a></p>
        {w.state !== "open" && (
          <>
            <h3>{`${ENDED[w.state]} ${ago(w.done!)}`}</h3>
            {w.reply && <><blockquote class="adquote" translate="no">{w.reply}</blockquote>{w.replied ? <p class="meta">The mail was sent</p> : <p class="ferr" role="alert">The mail did not go out</p>}</>}
            {() => problem.value && <p class="meta" translate="no">{problem.value}</p>}
          </>
        )}
        {w.state !== "shown" && <label class="adcheck"><input type="checkbox" onChange={(e: Event) => { sure.value = (e.target as HTMLInputElement).checked; }} /><span>The contact address on the store page is the same, or they showed it another way</span></label>}
        <h3>What to do</h3>
        {w.state === "open" && <span class="adseg" role="group" aria-label="What to do"><button type="button" aria-pressed={() => String(act.value === "show")} onClick={() => choose("show")}>Show it</button><button type="button" aria-pressed={() => String(act.value === "decline")} onClick={() => choose("decline")}>Decline</button></span>}
        <label for="adreply">Mail</label>
        {box}
        <p class="acts"><button type="button" class={() => (act.value === "show" ? "primary" : "danger")} disabled={() => end.busy.value || (act.value === "show" && !sure.value)} onClick={() => end.run(act.peek())}>{() => { const mail = !!text.value.trim(); return act.value === "show" ? (mail ? "Show it and write" : "Show it without a mail") : w.state === "shown" ? (mail ? "Take it down and write" : "Take it down without a mail") : (mail ? "Decline and write" : "Decline without a mail"); }}</button></p>
        {() => act.value === "show" && !sure.value && <p class="meta">Tick the box above first</p>}
        {() => end.error.value && <p class="ferr" role="alert">{end.error.value}</p>}
      </>
    );
  };

  const one = computed(() => page.value.list.find((w) => w.id === picked.value) ?? null);
  show(
    <div class="phead"><h1>{() => (open.value ? `${open.value} ${open.value === 1 ? "extension is" : "extensions are"} waiting to be shown` : "No extension is waiting")}</h1><a class="btn" href="/wins">See the page</a></div>,
    <div class={() => (one.value ? "adusers adreq on" : "adusers adreq")}>
      <div class="adlist">
        {() => (page.value.list.length ? (
          <table>
            <thead><tr><th>Extension</th><th>From</th><th>Sent</th><th>Term</th><th>State</th></tr></thead>
            <tbody>
              <For each={() => page.value.list} key={(w) => w.id}>
                {(w) => (
                  <tr aria-selected={() => String(picked.value === w.value.id)} onClick={() => pick(w.value.id)}>
                    <td><button type="button" class="linkbtn" translate="no">{() => w.value.name}</button></td><td translate="no">{() => w.value.email}</td><td>{() => ago(w.value.at)}</td>
                    <td translate="no">{() => w.value.term}</td><td>{() => (w.value.state === "open" ? <Chip cls="u-odd" label="Waiting" /> : <span class="meta">{ENDED[w.value.state]}</span>)}</td>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
        ) : <p class="meta">Nobody has sent one in yet</p>)}
      </div>
      {() => one.value && <aside class="adone"><One w={one.value} /></aside>}
    </div>,
  );
}
