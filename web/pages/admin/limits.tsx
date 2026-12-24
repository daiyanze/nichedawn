/** /admin/limits: which features run at all (src/switches.ts), who may use each and how often a day, for people without a login, with one, and with Pro. Nothing changes before Save. */
import type { AdminLimits, Caps, Feature, Limit, Rules } from "../../../src/me";
import { FEATURES } from "../../../src/features";
import { LIST } from "../../../src/config";
import { action, computed, signal } from "../../../lean";
import { FEATURE } from "../../lib/features";
import { touches } from "../../lib/touches";
import { ago } from "../../lib/when";
import { data, fmt, load, send, show, title } from "../../lib/site";

const AT = "/api/admin/limits";
type Who = "visitor" | "member" | "pro";
const WHO: Record<Who, [head: string, inName: string]> = { visitor: ["Without a login", "without a login"], member: ["Logged in", "logged in"], pro: ["With Pro", "with Pro"] };
/** How every list counts. */
const EACH = `A page of ${LIST.rows} rows is one use, and so is another order or filter`;
/** What the parts of the site are, where the name alone does not say it. */
const WHAT: Partial<Record<Feature, string>> = {
  today: "The first page", check: "Judging one term now, also from the extension and MCP", term: "The full page of a term. The summary needs no login", terms: `Explore and Compare. ${EACH}`,
  extension: "The full page of an extension. The summary needs no login", compare: "Up to 5 extensions side by side. Each set of them is one", lists: `All extensions, new, gone and rising. ${EACH}`, publisher: EACH, ports: EACH, signals: EACH, reports: "Days, this week and scan log", weekly: "A mail costs no uses, so only Closed makes a difference. When it goes out and its sender are set under Mail", download: "A data file opened from a link", mcp: "Calls by AI apps", mine: "How many it holds is set under this table", links: "Opening the page with the clicks. A click on a link is no use", listing: "One extension or draft beside the biggest of its term",
};

/** The settings to begin with. How many extensions a list holds is there also when nobody saved it yet. */
const start = (p: AdminLimits): Rules => ({ on: p.rules.on, features: structuredClone(p.rules.features), holds: { ...p.holds }, caps: structuredClone(p.caps), off: [...(p.rules.off ?? [])] });

export default async function limitsPage() {
  title("Access and limits");
  const page = signal(await load<AdminLimits>(AT)), draft = signal<Rules>(start(page.peek())), sure = signal(false);
  const changed = computed(() => JSON.stringify(draft.value) !== JSON.stringify(start(page.value)));
  const set = (part: Partial<Rules>) => { sure.value = false; save.clear(); draft.value = { ...draft.peek(), ...part }; };
  const put = (f: Feature, who: Who, v: Limit) => set({ features: { ...draft.peek().features, [f]: { ...draft.peek().features[f], [who]: v } } });
  const save = action(() => send<AdminLimits>(AT, draft.peek()), { done: (p) => { data.clear(); page.value = p; draft.value = start(p); sure.value = false; } });
  /** Three times Closed is the same as stopped (rules.ts, isOff), so it is said with the switch. */
  const shut = (f: Feature) => { const x = draft.value.features[f]; return draft.value.on && x.visitor === 0 && x.member === 0 && x.pro === 0; };
  const stopped = (f: Feature) => draft.value.off!.includes(f);
  const all = () => FEATURES.filter((f) => stopped(f) || shut(f));
  const turn = (f: Feature, on: boolean) => set({ off: on ? draft.peek().off!.filter((x) => x !== f) : FEATURES.filter((x) => x === f || draft.peek().off!.includes(x)) });
  const stops = computed(() => draft.value.off!.filter((f) => !start(page.value).off!.includes(f)));
  const starts = computed(() => start(page.value).off!.filter((f) => !draft.value.off!.includes(f)));
  /** Saving this can stop people who are on the site now. */
  const bites = () => draft.value.on || stops.value.length > 0;
  const closed = (who: Who) => FEATURES.filter((f) => draft.value.features[f][who] === 0).length;

  const List = ({ head, of, code }: { head: string; of: string[]; code?: boolean }) => (of.length
    ? <div><dt>{head}</dt>{of.map((x) => <dd translate={code ? "no" : undefined}>{x}</dd>)}</div> : null);
  /** The switch of a feature, and what goes with it once it is off. */
  const Main = ({ f }: { f: Feature }) => (
    <td>
      <b>{FEATURE[f]}</b>{WHAT[f] && <span class="meta">{WHAT[f]}</span>}
      <label class="adsw"><input type="checkbox" role="switch" aria-label={FEATURE[f]} checked={() => !stopped(f)} onChange={(e: Event) => turn(f, (e.target as HTMLInputElement).checked)} />
        <span>{() => (stopped(f) ? "Stopped" : shut(f) ? "Closed to everybody, so it counts as stopped" : "Running")}</span></label>
    </td>
  );
  const Gone = ({ f }: { f: Feature }) => {
    const t = touches(f, all());
    return (
      <tr class="adgone"><td colspan="4"><dl>
        <List head="Pages that close" of={t.pages} /><List head="Also" of={t.also} /><List head="Tools of AI apps" of={t.tools} code />
      </dl></td></tr>
    );
  };
  const names = (of: Feature[]) => of.map((f) => <b>{FEATURE[f]}</b>);

  const Cell = ({ f, who }: { f: Feature; who: Who }) => {
    const now = computed(() => draft.value.features[f][who]), used = who === "pro" ? [] : page.peek().used[f][who];
    const kind = computed(() => (now.value === null ? "open" : now.value === 0 ? "closed" : "some"));
    let last = now.peek() || (used.length ? Math.max(...used.map(([n]) => n)) : 10); // the number to begin with when a limit is picked
    const name = `${FEATURE[f]}, ${WHO[who][1]}`;
    const box = <input type="number" min="1" max={page.peek().most} step="1" inputmode="numeric" aria-label={`${name}, times a day`} value={String(now.peek() || last)} hidden={() => kind.value !== "some"}
      onInput={(e: Event) => { const n = Number((e.target as HTMLInputElement).value); if (Number.isInteger(n) && n > 0) last = n; put(f, who, n > 0 ? n : -1); }} /> as HTMLInputElement;
    const most = used.length ? Math.max(...used.map(([n]) => n)) : 0;
    const reached = () => { const l = now.value; return l ? used.reduce((s, [n, times]) => s + (n >= l ? times : 0), 0) : 0; };
    return (
      <td>
        <span class="adlimwho">{WHO[who][0]}</span>
        <span class="adlimset">
          <select aria-label={name} value={() => kind.value} onChange={(e: Event) => {
            const v = (e.target as HTMLSelectElement).value;
            if (v === "some") box.value = String(last);
            put(f, who, v === "open" ? null : v === "closed" ? 0 : last);
          }}>
            <option value="open">No limit</option><option value="some">Times a day</option><option value="closed">{who === "visitor" ? "Needs a login" : "Closed"}</option>
          </select>
          {box}
        </span>
        {who !== "pro" && <span class="meta">{() => (!most ? "Not used yet" : reached() ? `Most by one: ${fmt(most)}, limit reached ${fmt(reached())} times` : `Most by one: ${fmt(most)}`)}</span>}
      </td>
    );
  };

  const Held = ({ who }: { who: "member" | "pro" }) => (
    <tr><td><b>{WHO[who][0]}</b></td><td><span class="adlimset"><input type="number" min="1" max={page.peek().mostHeld} step="1" inputmode="numeric" aria-label={`Extensions on My extensions, ${WHO[who][1]}`} value={String(draft.peek().holds![who])}
      onInput={(e: Event) => set({ holds: { ...draft.peek().holds!, [who]: Number((e.target as HTMLInputElement).value) } })} /></span></td></tr>
  );

  const CapRow = ({ name, what, seen, get, put: write }: { name: string; what: string; seen: () => string | null; get: (c: Caps) => number; put: (c: Caps, n: number) => void }) => (
    <tr><td><b>{name}</b><span class="meta">{what}</span></td><td><span class="adlimset"><input type="number" min="1" max={page.peek().most} step="1" inputmode="numeric" aria-label={name} value={String(get(draft.peek().caps!))}
      onInput={(e: Event) => { const caps = structuredClone(draft.peek().caps!); write(caps, Number((e.target as HTMLInputElement).value)); set({ caps }); }} /></span>{() => seen() && <span class="meta">{seen()}</span>}</td></tr>
  );
  const most = (n: number) => (n ? `Most by one: ${fmt(n)}` : "Not used yet");

  show(
    <div class="phead"><h1>Access and limits</h1><span class="meta">{() => (page.value.at ? `Saved ${ago(page.value.at)}` : "Not saved yet: these are first guesses")}</span></div>,
    <div class="adfind"><span class="adseg" role="group" aria-label="What the settings do">
      <button type="button" aria-pressed={() => String(!draft.value.on)} onClick={() => set({ on: false })}>Only count</button>
      <button type="button" aria-pressed={() => String(draft.value.on)} onClick={() => set({ on: true })}>In force</button>
    </span></div>,
    <p class="adlimnote">{() => (draft.value.on
      ? `People without a login need one for ${closed("visitor")} of ${FEATURES.length} features. Whoever used up a day's uses is told when the next ones come`
      : "Everything is open to everybody and nobody is stopped. Uses are counted, to help you choose the numbers")}</p>,
    <div class="adlist"><table class="adlimits">
      <thead><tr><th>Feature</th><th>Without a login</th><th>Logged in</th><th>With Pro</th></tr></thead>
      <tbody>{() => { page.value; return FEATURES.map((f) => <><tr class={() => ({ adoff: stopped(f) || shut(f) })}><Main f={f} /><Cell f={f} who="visitor" /><Cell f={f} who="member" /><Cell f={f} who="pro" /></tr>{() => (stopped(f) || shut(f)) && <Gone f={f} />}</>); }}</tbody>
    </table></div>,
    <h2>How many extensions fit on My extensions</h2>,
    <div class="adlist"><table class="adlimits adprices"><thead><tr><th>Who</th><th>Extensions</th></tr></thead>
      <tbody>{() => { page.value; return <><Held who="member" /><Held who="pro" /></>; }}</tbody>
    </table></div>,
    <h2>The most, whatever somebody pays</h2>,
    <div class="adlist"><table class="adlimits adprices"><thead><tr><th>What</th><th>A day, where nothing else is said</th></tr></thead>
      <tbody>{() => { page.value; return <>
        <CapRow name="Different terms shown, without a login" what="Of the 1,000 or so of the last 30 days. One seen twice counts once" seen={() => null} get={(c) => c.terms.visitor} put={(c, n) => { c.terms.visitor = n; }} />
        <CapRow name="Different terms shown, logged in" what="For one account" seen={() => null} get={(c) => c.terms.member} put={(c, n) => { c.terms.member = n; }} />
        <CapRow name="Different terms shown, with Pro" what="For one account" seen={() => null} get={(c) => c.terms.pro} put={(c, n) => { c.terms.pro = n; }} />
        <CapRow name="Different terms shown, one connection" what="All free accounts behind one network address together" seen={() => null} get={(c) => c.terms.network} put={(c, n) => { c.terms.network = n; }} />
        <CapRow name="Extensions shown, without a login" what="Every row of a list, a search or a page counts. The store has about 420,000" seen={() => most(page.value.rows.visitor)} get={(c) => c.rows.visitor} put={(c, n) => { c.rows.visitor = n; }} />
        <CapRow name="Extensions shown, logged in" what="For one account" seen={() => most(page.value.rows.member)} get={(c) => c.rows.member} put={(c, n) => { c.rows.member = n; }} />
        <CapRow name="Extensions shown, with Pro" what="For one account" seen={() => null} get={(c) => c.rows.pro} put={(c, n) => { c.rows.pro = n; }} />
        <CapRow name="Extensions shown in 30 days, logged in" what="For one account. Against a script that takes a day's share every day" seen={() => null} get={(c) => c.month.member} put={(c, n) => { c.month.member = n; }} />
        <CapRow name="Extensions shown in 30 days, with Pro" what="For one account. Against a script that takes a day's share every day" seen={() => null} get={(c) => c.month.pro} put={(c, n) => { c.month.pro = n; }} />
        <CapRow name="Extensions shown, one connection" what="All free accounts behind one network address together" seen={() => most(page.value.rows.network)} get={(c) => c.network} put={(c, n) => { c.network = n; }} />
        <CapRow name="Instant checks by one person" what="The end also for uses that are paid for one by one" seen={() => null} get={(c) => c.check} put={(c, n) => { c.check = n; }} />
        <CapRow name="Files downloaded by one person" what="The end also for uses that are paid for one by one" seen={() => null} get={(c) => c.download} put={(c, n) => { c.download = n; }} />
        <CapRow name="Store pages read for everybody" what="After that, instant checks answer from the last scan. Holds also while uses are only counted" seen={() => `Read today: ${fmt(page.value.live)}`} get={(c) => c.live} put={(c, n) => { c.live = n; }} />
        <CapRow name="Login codes mailed to everybody" what="In any 24 hours. After that, only Google and GitHub log people in. Holds also while uses are only counted" seen={() => `Asked for in the last 24 hours: ${fmt(page.value.codes)}`} get={(c) => c.codes} put={(c, n) => { c.codes = n; }} />
      </>; }}</tbody>
    </table></div>,
    <div class="adlimbar">
      {() => (sure.value
        ? <>{() => stops.value.length > 0 && <span class="adnames"><span>Will be stopped</span>{names(stops.value)}</span>}
          {() => starts.value.length > 0 && <span class="adnames"><span>Will be started</span>{names(starts.value)}</span>}
          <span>{!draft.value.on || page.value.rules.on ? "This holds for everybody at once. Save it?" : `This starts to stop people: ${closed("visitor")} features will ask for a login. Turn it on?`}</span><button type="button" class="primary" disabled={() => save.busy.value} onClick={() => save.run()}>{!draft.value.on || page.value.rules.on ? "Yes, save" : "Yes, turn it on"}</button><button type="button" onClick={() => { sure.value = false; }}>Cancel</button></>
        : <><button type="button" class="primary" disabled={() => !changed.value || save.busy.value} onClick={() => { if (bites()) sure.value = true; else void save.run(); }}>Save</button>
          {changed.value && <button type="button" onClick={() => { save.clear(); draft.value = start(page.peek()); page.value = { ...page.peek() }; }}>Undo the changes</button>}</>)}
      {() => save.error.value && <p class="ferr" role="alert">{save.error.value}</p>}
    </div>,
    <ul class="adlimfoot meta">
      <li>A stopped feature is gone for everybody, administrators too, also while uses are only counted. Its numbers are kept for when it runs again</li>
      <li>The menu, the search, the home page, the manual, the price page and the site map leave a stopped feature out. Elsewhere its links become plain words</li>
      <li>{`The numbers under each setting are of the last ${page.peek().days} days, by one person in one day`}</li>
      <li>{`A saved change holds everywhere within ${page.peek().seconds} seconds`}</li>
      <li>The numbers never stop an administrator. To see what others see, open the site in a private window</li>
      <li>People without a login are told apart by their network address, so an office or a school shares one count</li>
      <li>The limits per minute against scripts stay on, whatever is set here</li>
    </ul>,
  );
}
