/** /mine/check: one extension's listing, or a draft of it, beside the biggest extensions of a term (src/listing.ts). ?id= and ?term= fill in the form; nothing is checked before the button is pressed, since a check is a use. */
import { LISTING } from "../../../src/config";
import { idIn } from "../../../src/items";
import type { ListingNote, ListingPage } from "../../../src/me";
import { action, handleSubmit, signal, type PageCtx } from "../../../lean";
import { LoginForm } from "../../components/login";
import { On } from "../../components/on";
import { Chip, Help, Icon, plural } from "../../components/ui";
import { storePage } from "../../lib/links";
import { me } from "../../lib/me";
import { fmt, q, send, show, title } from "../../lib/site";

/** What a note says, and what it is measured by. */
function words(n: ListingNote): [string, string | null] {
  const others = `${n.n} of ${n.of} others`, mid = (v: string) => `The middle one of ${n.of} others: ${v}`;
  switch (n.id) {
    case "nameLong": return [`The name has ${n.mine} characters`, `Chrome takes ${n.theirs} at most`];
    case "summaryLong": return [`The summary has ${n.mine} characters`, `Chrome takes ${n.theirs} at most`];
    case "noSummary": return ["There is no summary", "The store shows it under the name"];
    case "manifest": return ["It is built on Manifest V2", "The store takes only Manifest V3"];
    case "twins": return [n.n === 1 ? "Another extension has exactly this name" : `${fmt(n.n)} other extensions have exactly this name`, null];
    case "name": return [n.yes ? "The term is in the name" : "The term is not in the name", `${others} have it there`];
    case "summary": return [n.yes ? "The term is in the summary" : "The term is not in the summary", `${others} have it there`];
    case "summaryShort": return [`The summary has ${n.mine} ${plural(n.mine!, "character")}`, `The middle one of the others has ${n.theirs}`];
    case "languages": return [`It comes in ${n.mine} ${plural(n.mine!, "language")}`, mid(String(n.theirs))];
    case "sites": return [n.yes ? "It asks for access to every site" : "It does not ask for access to every site", `${others} ask for it`];
    case "permissions": return n.list!.length ? ["It asks for permissions few others need", null] : ["No permission stands out", null];
    case "privacy": return [n.yes ? "It links a privacy policy" : "It links no privacy policy", `${others} link one`];
    case "rating": return [`It is rated ${n.mine!.toFixed(1)}`, mid(n.theirs!.toFixed(1))];
    case "updated": return [`Last updated ${fmt(n.mine)} ${plural(n.mine!, "day")} ago`, mid(`${fmt(n.theirs)} ${plural(n.theirs!, "day")} ago`)];
  }
}
const GROUP = { fix: ["Fix before you publish", "s-suspected-spam"], look: ["Worth a look", "s-heating"], ok: ["Nothing to do", "s-dormant"] } as const;

const Notes = ({ p }: { p: ListingPage }) => (
  <>{(["fix", "look", "ok"] as const).map((state) => {
    const of = p.notes.filter((n) => n.state === state);
    return of.length > 0 && (
      <section class="chkgroup">
        <h2>{state === "fix" && p.id ? "Fix this" : GROUP[state][0]}</h2>
        <ul>{of.map((n) => {
          const [head, by] = words(n);
          return (
            <li>
              {state === "ok" ? <span>{head}</span> : <Chip cls={GROUP[state][1]} label={head} />}
              {by && <span class="meta">{by}</span>}
              {n.list?.map((x) => <span class="meta chkperm"><code translate="no">{x.name}</code> <span>{`${x.n} of ${n.of} others ask for it`}</span></span>)}
            </li>
          );
        })}</ul>
      </section>
    );
  })}</>
);

const Result = ({ p }: { p: ListingPage }) => (
  <>
    <div class="chkhead">
      <h2 translate="no">{p.name}</h2>
      {p.summary && <p translate="no">{p.summary}</p>}
      <On f="names"><p><a class="nmlink" href={`/name?name=${q(p.name)}${p.id ? `&id=${p.id}` : ""}`}>See who else has a name like this</a></p></On>
      {p.read && <p class="meta">{`As the store had it on ${p.read}`}</p>}
    </div>
    <Notes p={p} />
    {p.others.length < LISTING.enough && <p class="meta">{p.others.length ? "Too few extensions with users have this term in their name or summary to compare with" : "No extension with users has this term in its name or summary"}</p>}
    {p.others.length >= LISTING.enough && p.known < LISTING.enough && <p class="meta">{`Languages, permissions and privacy policies are not compared yet: the scan has read them for ${p.known} of these ${p.others.length} so far`}</p>}
    {p.others.length > 0 && <section class="chkgroup">
      <h2><span>Compared with the biggest for</span> <span translate="no">{p.term}</span></h2>
      <div class="scroll"><table>
        <thead><tr><th>extension</th><th class="n">users</th><th>term in name</th><th>term in summary</th></tr></thead>
        <tbody>{p.others.map((x) => (
          <tr><td><Icon id={x.id} px={16} /> <a class="t" href={`/item?id=${x.id}`} title={x.summary ?? undefined} translate="no">{x.name}</a></td><td class="n">{fmt(x.users)}</td><td>{x.inName ? "Has it" : ""}</td><td>{x.inSummary ? "Has it" : ""}</td></tr>
        ))}</tbody>
      </table></div>
    </section>}
  </>
);

export default function checkListingPage(ctx: PageCtx) {
  title("Check a listing");
  const { user, login, closed } = me.peek();
  if (!user && login !== "off" && closed?.includes("listing")) return show(<div class="spologin"><LoginForm heading="Log in to check a listing" lede="Compare it with the biggest extensions people find by the same term" /></div>);
  const id = idIn(ctx.query.get("id") ?? ""), term = signal(ctx.query.get("term") ?? ""), draft = signal(!id), got = signal<ListingPage | null>(null);
  const run = action((v: Record<string, unknown>) => send<ListingPage>("/api/listing", v), { done: (p) => { got.value = p; } });
  const swap = (to: boolean) => { run.clear(); draft.value = to; };
  const Term = () => <><label for="chkterm">Term it should be found by</label><input id="chkterm" name="term" required maxlength={LISTING.term} value={term.peek()} onInput={(e: Event) => { term.value = (e.target as HTMLInputElement).value; }} placeholder="tab manager" autocomplete="off" /></>;
  const Go = () => <><button type="submit" class="lgbtn primary" disabled={() => run.busy.value}>Check it</button>{() => run.error.value && <p class="ferr" role="alert">{run.error.value}</p>}</>;
  const InStore = () => (
    <form ref={(f: HTMLFormElement) => handleSubmit(f, (v) => run.run(v), { item: (v) => !idIn(String(v ?? "")) && "Paste the address of its page in the Chrome Web Store" })}>
      <label for="chkitem">Store link or ID</label>
      <input id="chkitem" name="item" required value={id ? storePage(id) : ""} placeholder="https://chromewebstore.google.com/detail/…" autocomplete="off" />
      <Term /><Go />
    </form>
  );
  const Draft = () => (
    <form ref={(f: HTMLFormElement) => handleSubmit(f, (v) => run.run(v))}>
      <label for="chkname">Name</label>
      <input id="chkname" name="name" required maxlength="300" autocomplete="off" />
      <label for="chksum">Summary</label>
      <textarea id="chksum" name="summary" rows="3" maxlength="1000"></textarea>
      <Term />
      <label for="chklangs">Number of languages (optional)</label>
      <input id="chklangs" name="langs" type="number" min="1" max="200" inputmode="numeric" />
      <label for="chkperms">Permissions, or the whole manifest.json (optional)</label>
      <textarea id="chkperms" name="perms" rows="4" maxlength="50000" spellcheck="false" placeholder="storage, tabs, https://*.example.com/*"></textarea>
      <Go />
      <p class="lgsmall">What you type is compared and not kept</p>
    </form>
  );
  show(
    <div class="phead"><h1>Check a listing <Help><p>Compares the name, summary, languages and permissions with up to {LISTING.others} of the biggest extensions that have the term in their name or summary.</p><p>What the store ranks by is not public. This counts what the others do, and does not promise a place in the store's search.</p><p>Permissions, languages and privacy policies are kept since 22 December 2026, so some of the others may still be without them. A part is compared once {LISTING.enough} of them are known.</p></Help></h1><a class="btn" href="/mine">My extensions</a></div>,
    <div class="chk">
      <div class="rqcard">
        <div class="adseg" role="group" aria-label="What to check">
          <button type="button" aria-pressed={() => String(!draft.value)} onClick={() => swap(false)}>In the store</button>
          <button type="button" aria-pressed={() => String(draft.value)} onClick={() => swap(true)}>Not launched yet</button>
        </div>
        {() => (draft.value ? <Draft /> : <InStore />)}
      </div>
      <div class="chkout" aria-live="polite">{() => got.value && <Result p={got.value} />}</div>
    </div>,
  );
}
