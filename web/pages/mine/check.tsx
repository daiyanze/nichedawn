/**
 * /mine/check: one extension in the store beside the biggest of a term (src/listing.ts), or a draft before it is submitted: its manifest and
 * description against the rules of the store, worked out in the browser (src/draft.ts), and then beside the same extensions, for which
 * only the term is sent. ?id= and ?term= fill in the form; nothing is compared before a button is pressed, since that is a use.
 */
import { LISTING } from "../../../src/config";
import { besideOf, checkDraft, DraftError, RULES, sayOf, sourceOf, type Draft, type Finding } from "../../../src/draft";
import { idIn } from "../../../src/items";
import type { ListingNote, ListingPage, ListPeers, ListSet } from "../../../src/me";
import { comparison } from "../../../src/notes";
import { action, bindValue, handleSubmit, signal, type PageCtx } from "../../../lean";
import { LoginForm } from "../../components/login";
import { On } from "../../components/on";
import { Chip, Help, Icon, plural } from "../../components/ui";
import { storePage } from "../../lib/links";
import { me } from "../../lib/me";
import { app, bindTips, fmt, load, q, send, show, title } from "../../lib/site";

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

const Result = ({ p }: { p: ListingPage }) => (
  <>
    <div class="chkhead">
      <h2 translate="no">{p.name}</h2>
      {p.summary && <p translate="no">{p.summary}</p>}
      <On f="names"><p><a class="nmlink" href={`/name?name=${q(p.name)}&id=${p.id}`}>See who else has a name like this</a></p></On>
      <p class="meta">{`As the store had it on ${p.read}`}</p>
    </div>
    <Beside p={p} />
  </>
);

const Notes = ({ p }: { p: ListingPage }) => (
  <>{(["fix", "look", "ok"] as const).map((state) => {
    const of = p.notes.filter((n) => n.state === state);
    return of.length > 0 && (
      <section class="chkgroup">
        <h2>{state === "fix" ? "Fix this" : GROUP[state][0]}</h2>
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

/** Beside the others of the term. */
const Beside = ({ p }: { p: ListingPage }) => (
  <>
    <Notes p={p} />
    {p.others.length < p.enough && <p class="meta">{p.others.length ? "Too few extensions with users have this term in their name or summary to compare with" : "No extension with users has this term in its name or summary"}</p>}
    {p.others.length >= p.enough && p.known < p.enough && <p class="meta">{`Languages, permissions and privacy policies are not compared yet: the scan has read them for ${p.known} of these ${p.others.length} so far`}</p>}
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

/** What the rules say about a draft. */
const Found = ({ d }: { d: Draft }) => {
  const Part = ({ state }: { state: "fix" | "look" }) => {
    const of = d.findings.filter((f) => RULES[f.id].state === state);
    return <>{of.length > 0 && <section class="chkgroup"><h2>{GROUP[state][0]}</h2><ul class="drf">{of.map((f) => <One f={f} />)}</ul></section>}</>;
  };
  const One = ({ f }: { f: Finding }) => {
    const [head, why] = sayOf(f), [label, url, day] = sourceOf(f.id);
    return (
      <li>
        <Chip cls={GROUP[RULES[f.id].state][1]} label={head} />
        <p class="drwhy">{why}</p>
        {!!f.list?.length && <ul>{f.list.map((x) => <li><code translate="no">{x.name}</code>{besideOf(f.id, x) && <span class="meta">{besideOf(f.id, x)}</span>}</li>)}</ul>}
        <p class="meta small lnsrc"><a href={url}>{label}</a><span>{`Read on ${day}`}</span></p>
      </li>
    );
  };
  const rest = d.looked - d.findings.length;
  return (
    <>
      <div class="chkhead">
        {d.side.name && <h2 translate="no">{d.side.name}</h2>}
        {d.side.summary && <p translate="no">{d.side.summary}</p>}
        {d.side.name && <On f="names"><p><a class="nmlink" href={`/name?name=${q(d.side.name)}`}>See who else has a name like this</a></p></On>}
      </div>
      <Part state="fix" /><Part state="look" />
      <p class="drrest">{!d.findings.length ? `None of the ${d.looked} rules found anything` : `The other ${rest} rules found nothing`}</p>
      <p class="meta">This sees the manifest and the description, not the code, the pictures or the privacy form. The store's reviewers can still refuse it</p>
    </>
  );
};

/** What was typed for a draft, while the app is open: it is kept nowhere else, and a visit to another page must not lose it. */
const typed = { manifest: signal(""), messages: signal(""), about: signal(""), langs: signal("") };
/** The absolute rules of a draft are said above the comparison already. */
const SAID = new Set<ListingNote["id"]>(["nameLong", "noSummary", "summaryLong", "manifest"]);

const DraftCheck = ({ set, term, swap }: { set: ListSet; term: ReturnType<typeof signal<string>>; swap: () => Node }) => {
  const found = signal<Draft | null>(null), wrong = signal<string | null>(null), beside = signal<ListingPage | null>(null), wants = signal(!!typed.messages.peek());
  let out!: HTMLElement;
  const check = (e: Event) => {
    e.preventDefault();
    beside.value = null; wrong.value = null; compare.clear();
    try {
      const d = checkDraft({ manifest: typed.manifest.peek(), messages: typed.messages.peek(), about: typed.about.peek() }, set);
      if (d.more) wants.value = true;
      found.value = d;
      // under the form on a phone
      if (innerWidth <= 860) out.scrollIntoView({ block: "start" });
    } catch (x) {
      if (!(x instanceof DraftError)) throw x;
      found.value = null;
      wrong.value = x.line ? `This is not valid JSON. Look at line ${x.line}, or the one before it` : "This is not valid JSON. Look for a missing comma, quote or bracket";
    }
  };
  // the draft stays here: the term goes out, the others come back
  const compare = action(() => send<ListPeers>("/api/listing", { term: term.peek() }), { done: (r) => {
    const d = found.peek(), n = Number(typed.langs.peek());
    if (!d) return;
    const p = comparison({ ...d.side, langs: Number.isInteger(n) && n > 0 ? n : null }, r.others, { term: r.term, words: r.words, id: null, read: null, twins: 0 }, set, Date.now());
    // without its messages the name and the summary are not known
    beside.value = { ...p, notes: p.notes.filter((x) => !SAID.has(x.id) && !(d.more && ["name", "summary", "summaryShort"].includes(x.id))) };
  } });
  const FileButton = ({ to, label }: { to: typeof typed.manifest; label: string }) => (
    <label class="drfile"><span>{label}</span><input type="file" accept=".json,application/json" onChange={async (e: Event) => { const el = e.target as HTMLInputElement, f = el.files?.[0]; if (f) to.value = await f.text(); el.value = ""; }} /></label>
  );
  return (
    <>
      <div class="rqcard">
        {swap()}
        <form onSubmit={check}>
          <div class="drhead"><label for="drman">manifest.json</label><FileButton to={typed.manifest} label="Choose the file" /></div>
          <textarea id="drman" class="drcode" rows="10" required maxlength="200000" spellcheck="false" translate="no" ref={(el: HTMLTextAreaElement) => { bindValue(el, typed.manifest); }}></textarea>
          <div hidden={() => !wants.value}>
            <div class="drhead"><label for="drmsg">messages.json of the default language</label><FileButton to={typed.messages} label="Choose the file" /></div>
            <textarea id="drmsg" class="drcode" rows="5" maxlength="500000" spellcheck="false" translate="no" ref={(el: HTMLTextAreaElement) => { bindValue(el, typed.messages); }}></textarea>
            <p class="lgsmall">The name or summary is in this file, so it is needed to check them</p>
          </div>
          <label for="drabout">Description on the store page (optional)</label>
          <textarea id="drabout" rows="5" maxlength="20000" ref={(el: HTMLTextAreaElement) => { bindValue(el, typed.about); }}></textarea>
          <button type="submit" class="lgbtn primary">Check it</button>
          {() => wrong.value && <p class="ferr" role="alert">{wrong.value}</p>}
          <p class="lgsmall">Checked in this browser. Nothing here is sent to us, and you can check as often as you like</p>
        </form>
      </div>
      <div class="chkout" ref={(el: HTMLElement) => { out = el; }}>
        <div aria-live="polite">{() => (found.value ? <Found d={found.value} /> : <p class="meta">What to fix and what to look at again appears here, with the rule of the store behind it</p>)}</div>
        <section class="drbeside" hidden={() => !found.value}>
          <h2>Compare it with others of its kind</h2>
          <form class="drterm" onSubmit={(e: Event) => { e.preventDefault(); if (term.peek().trim()) void compare.run(); }}>
            <div><label for="drterm">Term it should be found by</label><input id="drterm" required maxlength={LISTING.term} placeholder="tab manager" autocomplete="off" ref={(el: HTMLInputElement) => { bindValue(el, term); }} /></div>
            <div><label for="drlangs">Languages (optional)</label><input id="drlangs" type="number" min="1" max="200" inputmode="numeric" ref={(el: HTMLInputElement) => { bindValue(el, typed.langs); }} /></div>
            <button type="submit" class="lgbtn" disabled={() => compare.busy.value}>Compare</button>
          </form>
          {() => compare.error.value && <p class="ferr" role="alert">{compare.error.value}</p>}
          <p class="meta">Only the term is sent. This counts as one of the day's listing checks</p>
          <div aria-live="polite">{() => beside.value && <Beside p={beside.value} />}</div>
          <p class="acts"><a class="nmlink" href={() => `/launch?name=${q(found.value?.side.name ?? "")}&words=${q(found.value?.side.summary ?? "")}&term=${q(term.value)}`}>Plan the launch</a></p>
        </section>
      </div>
    </>
  );
};

export default async function checkListingPage(ctx: PageCtx) {
  title("Check a listing");
  const { user, login, closed } = me.peek();
  if (!user && login !== "off" && closed?.includes("listing")) return show(<div class="spologin"><LoginForm heading="Log in to check a listing" lede="Check your manifest before you submit it, and compare it with the biggest extensions people find by the same term" /></div>);
  const set = await load<ListSet>("/api/listing/set");
  const id = idIn(ctx.query.get("id") ?? ""), term = signal(ctx.query.get("term") ?? ""), draft = signal(!id), got = signal<ListingPage | null>(null);
  const run = action((v: Record<string, unknown>) => send<ListingPage>("/api/listing", v), { done: (p) => { got.value = p; } });
  const swap = (to: boolean) => { run.clear(); draft.value = to; };
  const Swap = () => (
    <div class="adseg" role="group" aria-label="What to check">
      <button type="button" aria-pressed={() => String(draft.value)} onClick={() => swap(true)}>Before you submit</button>
      <button type="button" aria-pressed={() => String(!draft.value)} onClick={() => swap(false)}>In the store</button>
    </div>
  );
  const InStore = () => (
    <>
      <div class="rqcard">
        <Swap />
        <form ref={(f: HTMLFormElement) => handleSubmit(f, (v) => run.run(v), { item: (v) => !idIn(String(v ?? "")) && "Paste the address of its page in the Chrome Web Store" })}>
          <label for="chkitem">Store link or ID</label>
          <input id="chkitem" name="item" required value={id ? storePage(id) : ""} placeholder="https://chromewebstore.google.com/detail/…" autocomplete="off" />
          <label for="chkterm">Term it should be found by</label>
          <input id="chkterm" name="term" required maxlength={LISTING.term} placeholder="tab manager" autocomplete="off" ref={(el: HTMLInputElement) => { bindValue(el, term); }} />
          <button type="submit" class="lgbtn primary" disabled={() => run.busy.value}>Check it</button>
          {() => run.error.value && <p class="ferr" role="alert">{run.error.value}</p>}
        </form>
      </div>
      <div class="chkout" aria-live="polite">{() => got.value && <Result p={got.value} />}</div>
    </>
  );
  show(
    <div class="phead"><h1>Check a listing <Help><p>Before you submit, it checks the manifest and the description against the rules on Google's own pages. Each finding links the page and says when we read it.</p><p>{`The comparison takes up to ${set.others} of the biggest extensions that have the term in their name or summary.`}</p><p>What the store ranks by is not public. This counts what the others do, and does not promise a place in the store's search.</p><p>{`Permissions, languages and privacy policies are kept since 22 December 2026, so some of the others may still be without them. A part is compared once ${set.enough} of them are known.`}</p></Help></h1><On f="mine"><a class="btn" href="/mine">My extensions</a></On></div>,
    <div class="chk">{() => (draft.value ? <DraftCheck set={set} term={term} swap={() => <Swap />} /> : <InStore />)}</div>,
  );
  bindTips(app);
}
