/**
 * /mine/check: one extension in the store beside the biggest of a term (src/listing.ts), or a draft before it is submitted: its manifest and
 * description against the rules of the store, worked out in the browser (src/draft.ts), and then beside the same extensions, for which
 * only the term is sent. ?id= and ?term= fill in the form; nothing is compared before a button is pressed, since that is a use.
 * What is filled in once does not stay beside the results: the editor has the whole width, and gives it to them after the check.
 */
import { LISTING } from "../../../src/config";
import { besideOf, checkDraft, RULES, sayOf, sourceOf, type Draft, type Finding } from "../../../src/draft";
import { idIn } from "../../../src/items";
import { faultSays, formatJson, lineOf, readJson, type JsonText, type Mark, type Range } from "../../../src/json";
import type { ListingNote, ListingPage, ListPeers, ListSet } from "../../../src/me";
import { comparison } from "../../../src/notes";
import { action, bindValue, computed, effect, handleSubmit, Html, MAC, signal, untrack, type PageCtx } from "../../../lean";
import { CopyButton } from "../../components/copy";
import { ic } from "../../components/icons";
import { JsonEdit, JsonLines, type JsonEditor } from "../../components/jsonedit";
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

const MARK = { fix: "mk-fix", look: "mk-look" } as const;
const marksOf = (of: Finding[]): Mark[] => of.flatMap((f) => (f.at ?? []).map((r) => ({ ...r, cls: MARK[RULES[f.id].state] })));

/** One thing a rule found: what it is on the left, the lines it is about on the right. */
const One = ({ f, text, read, edit }: { f: Finding; text: string; read: JsonText; edit: (to: Range) => void }) => {
  const [head, why] = sayOf(f), [label, url, day] = sourceOf(f.id), marks = marksOf([f]);
  // what the marked lines already show is not listed again
  const list = (f.list ?? []).filter((x) => !marks.length || besideOf(f.id, x));
  return (
    <li>
      <div>
        <Chip cls={GROUP[RULES[f.id].state][1]} label={head} />
        <p class="drwhy">{why} <a href={url} title={`Read on ${day}`}>{label}</a></p>
      </div>
      <div>
        {marks.length > 0 && <JsonLines text={text} read={read} marks={marks} onOpen={edit} />}
        {f.n !== undefined && f.most !== undefined && f.n > f.most && <p class="drlen"><span class="drbar" aria-hidden="true"><i style={`width:${(f.most / f.n) * 100}%`}></i></span><span>{`${f.n} / ${f.most}`}</span></p>}
        {list.length > 0 && <ul class="drlist">{list.map((x) => (
          <li>{f.id === "old" ? <><del translate="no">{x.name}</del>{x.to && <ins translate="no">{x.to}</ins>}</> : <><code translate="no">{x.name}</code><span class="meta">{besideOf(f.id, x)}</span></>}</li>
        ))}</ul>}
      </div>
    </li>
  );
};

/** What was typed for a draft, while the app is open: it is kept nowhere else, and a visit to another page must not lose it. */
const typed = { manifest: signal(""), messages: signal(""), about: signal(""), langs: signal(""), checked: signal(false) };
/** The absolute rules of a draft are said above the comparison already. */
const SAID = new Set<ListingNote["id"]>(["nameLong", "noSummary", "summaryLong", "manifest"]);
const EXAMPLE = `{
  "manifest_version": 3,
  "name": "Tab Tidy",
  "version": "1.02",
  "description": "Sorts the tabs of every window by site",
  "icons": { "48": "icons/48.png" },
  "permissions": ["tabs", "storage", "history", "contextMenu"],
  "host_permissions": ["https://example.com"],
  "background": { "scripts": ["background.js"] }
}
`;
type Part = "manifest" | "messages" | "about";

const DraftCheck = ({ set, term }: { set: ListSet; term: ReturnType<typeof signal<string>> }) => {
  const beside = signal<ListingPage | null>(null), part = signal<Part>("manifest"), over = signal(false), caret = signal(0);
  const read = { manifest: computed(() => readJson(typed.manifest.value)), messages: computed(() => readJson(typed.messages.value)) };
  /** The file that cannot be read, if one was given. */
  const broken = computed(() => (typed.manifest.value.trim() && read.manifest.value.fault ? "manifest" : typed.messages.value.trim() && read.messages.value.fault ? "messages" : null));
  const found = computed<Draft | null>(() => (broken.value || !typed.manifest.value.trim() ? null : checkDraft({ manifest: typed.manifest.value, messages: typed.messages.value, about: typed.about.value }, set)));
  const count = (d: Draft, state: "fix" | "look") => d.findings.filter((f) => RULES[f.id].state === state).length;
  const wants = computed(() => !!typed.messages.value || !!found.value?.more);
  const editors = {} as Record<"manifest" | "messages", JsonEditor>;
  let head!: HTMLElement;
  effect(() => { typed.manifest.value; typed.messages.value; untrack(() => { beside.value = null; }); });

  const edit = (which: Part, to?: Range) => {
    typed.checked.value = false; part.value = which;
    if (which === "about") document.getElementById("drabout")?.focus(); else editors[which].go(to ?? { from: 0, to: 0 });
  };
  const check = (e?: Event) => {
    e?.preventDefault();
    if (broken.peek()) return edit(broken.peek()!, read[broken.peek()!].peek().fault!);
    if (!found.peek()) return edit("manifest");
    typed.checked.value = true;
    head.focus({ preventScroll: true });
    document.querySelector("#scroll")?.scrollTo(0, 0);
  };
  const format = (which: "manifest" | "messages") => { const r = read[which].peek(), t = typed[which].peek(); if (r.fault) editors[which].go(r.fault); else editors[which].put(formatJson(t, r.tokens)); };
  /** A file from the disk. One that was made small is laid out in lines, or there is nothing to point at. */
  const take = async (f: File | undefined) => {
    if (!f) return;
    const text = (await f.text()).replace(/\r\n?/g, "\n"), which = /messages/i.test(f.name) || part.peek() === "messages" ? "messages" : "manifest", r = readJson(text);
    typed[which].value = !r.fault && text.split("\n").some((l) => l.length > 200) ? formatJson(text, r.tokens) : text;
    if (broken.peek()) edit(broken.peek()!, read[broken.peek()!].peek().fault!); else part.value = which;
  };
  const Open = () => (
    <label class="btn drfile" title="Open file"><Html html={ic("upload")} /><span>Open file</span><input type="file" accept=".json,application/json" aria-label="Open file" onChange={(e: Event) => { const el = e.target as HTMLInputElement; void take(el.files?.[0]); el.value = ""; }} /></label>
  );
  const Tab = ({ of, label, own }: { of: Part; label: string; own?: boolean }) => <button type="button" aria-pressed={() => String(part.value === of)} translate={own ? undefined : "no"} onClick={() => { part.value = of; }}>{label}</button>;
  const Counts = ({ d }: { d: Draft }) => (
    <span class="drsum">
      {(["fix", "look"] as const).map((s) => count(d, s) > 0 && <Chip cls={GROUP[s][1]} label={s === "fix" ? `${count(d, s)} to fix` : `${count(d, s)} worth a look`} />)}
      {d.findings.length === 0 && !d.more ? <Chip cls="v-go" label={`None of the ${d.looked} rules found anything`} /> : <span class="meta">{`${d.looked - d.findings.length} of ${d.looked} found nothing`}</span>}
    </span>
  );
  /** The line under the editor: the mistake, or what the line with the caret is about, or how it stands. */
  const status = () => {
    if (part.value === "about") return <span class="meta">{`${fmt([...typed.about.value].length)} ${plural([...typed.about.value].length, "character")}`}</span>;
    const which = part.value, text = typed[which].value, fault = read[which].value.fault;
    if (!text.trim()) return which === "messages" ? <span class="meta">The name or summary is in this file</span> : null;
    if (fault) return <button type="button" class="drfault" onClick={() => editors[which].go(fault)}><b>{`Line ${lineOf(text, fault.from)}`}</b><Chip cls="s-suspected-spam" label={faultSays[fault.why]} /></button>;
    const d = found.value;
    if (!d) return null;
    // what the caret is in, else the first thing on its line
    const at = caret.value, line = lineOf(text, at), about = (on: (r: Range) => boolean) => (which === "manifest" ? d.findings.find((f) => f.at?.some(on)) : undefined);
    const here = about((r) => r.from <= at && at <= r.to) ?? about((r) => lineOf(text, r.from) === line);
    return <><Counts d={d} />{here && <span class="drhere"><b>{`Line ${line}`}</b><span>{sayOf(here)[0]}</span></span>}</>;
  };
  const marks = (which: "manifest" | "messages") => (): Mark[] => { const { fault } = read[which].value; return fault ? (typed[which].value.trim() ? [{ ...fault, cls: MARK.fix }] : []) : which === "manifest" && found.value ? marksOf(found.value.findings) : []; };
  // the draft stays here: the term goes out, the others come back
  const compare = action(() => send<ListPeers>("/api/listing", { term: term.peek() }), { done: (r) => {
    const d = found.peek(), n = Number(typed.langs.peek());
    if (!d) return;
    const p = comparison({ ...d.side, langs: Number.isInteger(n) && n > 0 ? n : null }, r.others, { term: r.term, words: r.words, id: null, read: null, twins: 0 }, set, Date.now());
    // without its messages the name and the summary are not known
    beside.value = { ...p, notes: p.notes.filter((x) => !SAID.has(x.id) && !(d.more && ["name", "summary", "summaryShort"].includes(x.id))) };
  } });
  const Found = ({ d }: { d: Draft }) => {
    const text = typed.manifest.peek(), r = read.manifest.peek();
    const Group = ({ state }: { state: "fix" | "look" }) => <>{count(d, state) > 0 && <section class="chkgroup"><h2>{GROUP[state][0]}</h2><ul class="drf">{d.findings.filter((f) => RULES[f.id].state === state).map((f) => <One f={f} text={text} read={r} edit={(to) => edit("manifest", to)} />)}</ul></section>}</>;
    return (
      <>
        <p class="drcount"><Counts d={d} /><Help><p>This sees the manifest and the description, not the code, the pictures or the privacy form. The store's reviewers can still refuse it</p></Help></p>
        {d.more && <p class="drmore"><Chip cls="s-heating" label="The name or summary is in messages.json" /><button type="button" onClick={() => edit("messages")}>Add it</button></p>}
        <Group state="fix" /><Group state="look" />
      </>
    );
  };
  return (
    <>
      <form hidden={() => typed.checked.value && !!found.value} onSubmit={check} onKeyDown={(e: KeyboardEvent) => { if (e.key === "Enter" && (MAC ? e.metaKey : e.ctrlKey)) check(e); }}>
        <div class={() => ({ dred: true, over: over.value })}
          onDragOver={(e: DragEvent) => { if (e.dataTransfer?.types.includes("Files")) { e.preventDefault(); over.value = true; } }} onDragLeave={() => { over.value = false; }}
          onDrop={(e: DragEvent) => { over.value = false; if (e.dataTransfer?.files.length) { e.preventDefault(); void take(e.dataTransfer.files[0]); } }}>
          <div class="drtools">
            <div class="adseg" role="group" aria-label="Files"><Tab of="manifest" label="manifest.json" />{() => wants.value && <Tab of="messages" label="messages.json" />}<Tab of="about" label="Store description" own /></div>
            <div class="dracts" hidden={() => part.value === "about" || (part.value === "manifest" && !typed.manifest.value)}>
              <Open />
              <button type="button" title="Format JSON" aria-label="Format JSON" onClick={() => { if (part.peek() !== "about") format(part.peek() as "manifest"); }}><Html html={ic("code")} /><span>Format JSON</span></button>
              <CopyButton text={() => typed[part.peek()].peek()} label="Copy" said="Copied" />
            </div>
          </div>
          <div class="drpane" hidden={() => part.value !== "manifest"}><JsonEdit id="drman" label="manifest.json" text={typed.manifest} read={() => read.manifest.value} marks={marks("manifest")} caret={caret} placeholder="Paste manifest.json, or drop the file here" ref={(e) => { editors.manifest = e; }} />
            <div class="drempty" hidden={() => !!typed.manifest.value}><Open /><button type="button" onClick={() => editors.manifest.put(EXAMPLE)}><Html html={ic("code")} /><span>Try an example</span></button></div>
          </div>
          <div hidden={() => part.value !== "messages"}><JsonEdit id="drmsg" label="messages.json of the default language" text={typed.messages} read={() => read.messages.value} marks={marks("messages")} placeholder="Paste _locales/en/messages.json, or drop the file here" ref={(e) => { editors.messages = e; }} /></div>
          <div hidden={() => part.value !== "about"}><textarea id="drabout" class="drabout" maxlength="20000" aria-label="Store description" placeholder="Paste the description of the store page (optional)" ref={(el: HTMLTextAreaElement) => { bindValue(el, typed.about); }}></textarea></div>
          <div class="drstat" aria-live="polite">{status}</div>
        </div>
        <div class="drgo"><button type="submit" class="primary">Check it<kbd>{MAC ? "⌘ ↵" : "Ctrl ↵"}</kbd></button><span class="meta">Stays in this browser</span></div>
      </form>
      <div hidden={() => !typed.checked.value || !found.value}>
        <div class="chkhead drtop">
          <div tabindex="-1" ref={(el: HTMLElement) => { head = el; }}>
            <h2 translate="no">{() => found.value?.side.name || "manifest.json"}</h2>
            <p translate="no">{() => found.value?.side.summary}</p>
          </div>
          <div class="dracts"><Open /><button type="button" onClick={() => edit("manifest")}>Edit</button></div>
        </div>
        <div>{() => typed.checked.value && found.value && <Found d={found.value} />}</div>
        <section class="drbeside">
          <h2>Compare it with others of its kind</h2>
          <form class="drterm" onSubmit={(e: Event) => { e.preventDefault(); if (term.peek().trim()) void compare.run(); }}>
            <div><label for="drterm">Term it should be found by</label><input id="drterm" required maxlength={LISTING.term} placeholder="tab manager" autocomplete="off" ref={(el: HTMLInputElement) => { bindValue(el, term); }} /></div>
            <div><label for="drlangs">Languages (optional)</label><input id="drlangs" type="number" min="1" max="200" inputmode="numeric" ref={(el: HTMLInputElement) => { bindValue(el, typed.langs); }} /></div>
            <button type="submit" class="lgbtn" disabled={() => compare.busy.value}>Compare</button>
          </form>
          {() => compare.error.value && <p class="ferr" role="alert">{compare.error.value}</p>}
          <p class="meta">Only the term is sent. This counts as one of the day's listing checks</p>
          <div aria-live="polite">{() => beside.value && <Beside p={beside.value} />}</div>
        </section>
        <p class="drnext">
          <On f="names">{() => found.value?.side.name && <a class="nmlink" href={`/name?name=${q(found.value.side.name)}`}>See who else has a name like this</a>}</On>
          <a class="nmlink" href={() => `/launch?name=${q(found.value?.side.name ?? "")}&words=${q(found.value?.side.summary ?? "")}&term=${q(term.value)}`}>Plan the launch</a>
        </p>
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
      <form class="mineadd" ref={(f: HTMLFormElement) => handleSubmit(f, (v) => run.run(v), { item: (v) => !idIn(String(v ?? "")) && "Paste the address of its page in the Chrome Web Store" })}>
        <div><label for="chkitem">Store link or ID</label>
          <input id="chkitem" name="item" required value={id ? storePage(id) : ""} placeholder="https://chromewebstore.google.com/detail/…" autocomplete="off" /></div>
        <div><label for="chkterm">Term it should be found by</label>
          <input id="chkterm" name="term" required maxlength={LISTING.term} placeholder="tab manager" autocomplete="off" ref={(el: HTMLInputElement) => { bindValue(el, term); }} /></div>
        <button type="submit" class="primary" disabled={() => run.busy.value}>Check it</button>
        {() => run.error.value && <p class="ferr" role="alert">{run.error.value}</p>}
      </form>
      <div class="chkout" aria-live="polite">{() => got.value && <Result p={got.value} />}</div>
    </>
  );
  show(
    <div class="phead"><h1>Check a listing <Help><p>Before you submit, it checks the manifest and the description against the rules on Google's own pages. Each finding links the page and says when we read it.</p><p>{`The comparison takes up to ${set.others} of the biggest extensions that have the term in their name or summary.`}</p><p>What the store ranks by is not public. This counts what the others do, and does not promise a place in the store's search.</p><p>{`Permissions, languages and privacy policies are kept since 22 December 2026, so some of the others may still be without them. A part is compared once ${set.enough} of them are known.`}</p></Help></h1><On f="mine"><a class="btn" href="/mine">My extensions</a></On></div>,
    <div class="chk"><Swap />{() => (draft.value ? <DraftCheck set={set} term={term} /> : <InStore />)}</div>,
  );
  bindTips(app);
}
