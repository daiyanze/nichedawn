/** /admin/requests: publishers who asked for an entry to be corrected or removed, one at a time. ?id= is the one open. */
import type { AdminRequest, AdminRequestDone, AdminRequests } from "../../../src/me";
import { action, computed, For, setQuery, signal, type PageCtx } from "../../../lean";
import { ago } from "../../lib/when";
import { storePage } from "../../lib/links";
import { replyFor, type Outcome } from "../../lib/replies";
import { data, load, send, show, title } from "../../lib/site";
import { readWaiting } from "../../shell/admin";

const LIST = "/api/admin/requests", DAY = 86400_000;
const ENDED = { removed: "Removed", corrected: "Corrected", declined: "Declined" } as const;
const ACTS: [id: Outcome, label: string, go: string, plain: string][] = [["remove", "Remove", "Remove and reply", "Remove without a reply"], ["correct", "Correct", "Mark as corrected and reply", "Mark as corrected"], ["decline", "Decline", "Decline and reply", "Decline without a reply"]];
const FIELD: Record<string, string> = { name: "name", category: "category", created: "launch date", updated: "last update", site: "website", summary: "summary", rating: "rating", users: "users" };

export default async function requestsPage(ctx: PageCtx) {
  title("Corrections and removal");
  const page = signal(await load<AdminRequests>(LIST)), picked = signal<string | null>(ctx.query.get("id"));
  const problem = signal<string | null>(null); // why the last reply did not go out
  const pick = (id: string | null) => { problem.value = null; picked.value = id; setQuery({ id: id ?? "" }); };
  const open = computed(() => page.value.list.filter((r) => r.state === "open").length);
  const put = (r: AdminRequest) => { page.value = { ...page.peek(), list: page.peek().list.map((x) => (x.id === r.id ? r : x)) }; };
  const waited = (r: AdminRequest) => Math.floor((page.peek().now - r.at) / DAY);
  /** Only one that is close to breaking the promise carries a dot. */
  const State = ({ of: r }: { of: AdminRequest }) => {
    if (r.state !== "open") return <span class="meta">{ENDED[r.state]}</span>;
    const n = waited(r), text = n < 1 ? "Came today" : `Waiting ${n} ${n === 1 ? "day" : "days"}`;
    return n >= page.peek().days - 2 ? <span class="chipst u-odd"><i></i>{text}</span> : <span>{text}</span>;
  };

  const One = ({ r }: { r: AdminRequest }) => {
    const act = signal<Outcome>(r.kind), sure = signal(false);
    const text = signal(replyFor(r, r.kind));
    const box = <textarea id="adreply" rows="9" maxlength="2000" value={text.peek()} onInput={(e: Event) => { text.value = (e.target as HTMLTextAreaElement).value; }}></textarea> as HTMLTextAreaElement;
    // a reply that was changed by hand stays when another way out is picked
    const choose = (a: Outcome) => { if (text.peek() === replyFor(r, act.peek())) box.value = text.value = replyFor(r, a); act.value = a; };
    const changed = signal<string[] | null>(null);
    const reread = action(() => send<{ changed: string[] }>("/api/admin/request-reread", { id: r.id }), { done: (d) => { data.clear(); changed.value = d.changed; } });
    const end = action((what: Outcome | "undo") => send<AdminRequestDone>(`/api/admin/request-${what}`, { id: r.id, reply: what === "undo" ? "" : text.peek() }), {
      done: (d) => { data.clear(); problem.value = d.error; put(d.request); void readWaiting(); },
    });
    const mailto = (body: string) => `mailto:${encodeURIComponent(r.email)}?subject=${encodeURIComponent(`Nichedawn: ${r.name}`)}&body=${encodeURIComponent(body)}`;
    const failed = () => end.error.value && <p class="ferr" role="alert">{end.error.value}</p>;
    const blocked = () => end.busy.value || (act.value === "remove" && !sure.value);
    return (
      <>
        <button type="button" class="linkbtn adclose" onClick={() => pick(null)}>All requests</button>
        <h2 translate="no">{r.name}</h2>
        <p class="meta">{`${r.kind === "remove" ? "Asks for removal" : "Asks for a correction"}, sent ${ago(r.at)}`}</p>
        {r.words && <blockquote class="adquote" translate="no">{r.words}</blockquote>}
        <h3>Is it the publisher?</h3>
        <dl class="adfacts"><div><dt>From</dt><dd translate="no">{r.email}</dd></div></dl>
        <p>{r.confirmed ? <span>They opened the link in our mail, so the address is theirs</span> : <span class="chipst u-odd"><i></i>The address is not confirmed: anybody could have typed it</span>}</p>
        <p class="acts"><a class="btn" href={storePage(r.item)}>Open the store page</a></p>
        {r.state === "open" ? (
          <>
            <label class="adcheck"><input type="checkbox" checked={sure.peek()} onChange={(e: Event) => { sure.value = (e.target as HTMLInputElement).checked; }} /><span>The contact address on the store page is the same</span></label>
            <h3>What to do</h3>
            <span class="adseg" role="group" aria-label="What to do">{ACTS.map(([id, label]) => <button type="button" aria-pressed={() => String(act.value === id)} onClick={() => choose(id)}>{label}</button>)}</span>
            {() => act.value === "correct" && (
              <div class="adreread">
                <p class="meta">The site shows what the store shows. Read the page again to bring the entry up to date</p>
                <button type="button" disabled={() => reread.busy.value} onClick={() => reread.run()}>Read the store page again</button>
                {() => changed.value && <p role="status">{changed.value.length ? <><span>Now up to date, changed:</span> {changed.value.map((f, i) => <>{i ? ", " : ""}<span>{FIELD[f] ?? f}</span></>)}</> : "Nothing has changed since the last read"}</p>}
                {() => reread.error.value && <p class="ferr" role="alert">{reread.error.value}</p>}
              </div>
            )}
            <label for="adreply">Reply</label>
            {box}
            <p class="acts"><button type="button" class={() => (act.value === "remove" ? "danger" : "primary")} disabled={blocked} onClick={() => end.run(act.peek())}>{() => { const a = ACTS.find(([id]) => id === act.value)!; return text.value.trim() ? a[2] : a[3]; }}</button></p>
            {() => (act.value === "remove" ? <p class="meta">{sure.value ? `It can be put back for ${page.peek().undoDays} days` : "Tick the box above first"}</p> : null)}
          </>
        ) : (
          <>
            <h3>{`${ENDED[r.state]} ${ago(r.done!)}`}</h3>
            {r.reply && <blockquote class="adquote" translate="no">{r.reply}</blockquote>}
            {r.reply && (r.replied ? <p class="meta">The reply was sent</p> : <><p class="ferr" role="alert">The reply did not go out</p><p class="acts"><a class="btn" href={mailto(r.reply)}>Send it from your own mail</a></p></>)}
            {() => problem.value && <p class="meta" translate="no">{problem.value}</p>}
            <p class="acts"><button type="button" disabled={() => end.busy.value} onClick={() => end.run("undo")}>{r.state === "removed" ? "Put it back" : "Open it again"}</button></p>
          </>
        )}
        {failed}
      </>
    );
  };

  const one = computed(() => page.value.list.find((r) => r.id === picked.value) ?? null);
  show(
    <div class="phead"><h1>{() => (open.value ? `${open.value} ${open.value === 1 ? "request is" : "requests are"} waiting` : "No request is waiting")}</h1><span class="meta">{`The form promises an answer within ${page.peek().days} days`}</span></div>,
    <div class={() => (one.value ? "adusers adreq on" : "adusers adreq")}>
      <div class="adlist">
        {() => (page.value.list.length ? (
          <table>
            <thead><tr><th>Extension</th><th>From</th><th>Sent</th><th>Asks for</th><th>State</th></tr></thead>
            <tbody>
              <For each={() => page.value.list} key={(r) => r.id}>
                {(r) => (
                  <tr aria-selected={() => String(picked.value === r.value.id)} onClick={() => pick(r.value.id)}>
                    <td><button type="button" class="linkbtn" translate="no">{() => r.value.name}</button></td><td translate="no">{() => r.value.email}</td><td>{() => ago(r.value.at)}</td>
                    <td>{() => (r.value.kind === "remove" ? "Removal" : "Correction")}</td><td>{() => <State of={r.value} />}</td>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
        ) : <p class="meta">Nobody has asked for anything yet</p>)}
      </div>
      {() => one.value && <aside class="adone"><One r={one.value} /></aside>}
    </div>,
  );
}
