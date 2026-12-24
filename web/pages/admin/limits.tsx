/** /admin/limits: who may use each feature and how often a day, for people without a login, with one, and with Pro. Nothing changes before Save. */
import type { AdminLimits, Feature, Limit, Rules } from "../../../src/me";
import { FEATURES } from "../../../src/features";
import { action, computed, signal } from "../../../lean";
import { FEATURE } from "../../lib/features";
import { ago } from "../../lib/when";
import { data, fmt, load, send, show, title } from "../../lib/site";

const AT = "/api/admin/limits";
type Who = "visitor" | "member" | "pro";
const WHO: Record<Who, [head: string, inName: string]> = { visitor: ["Without a login", "without a login"], member: ["Logged in", "logged in"], pro: ["With Pro", "with Pro"] };
/** What the parts of the site are, where the name alone does not say it. */
const WHAT: Partial<Record<Feature, string>> = {
  today: "The first page", check: "Judging one term now, also from the extension and MCP", term: "The full page of a term. The summary is always open", terms: "Explore and Compare",
  extension: "The full page of an extension. The summary is always open", lists: "All extensions, new, gone and rising", reports: "Days, this week and scan log", download: "A data file opened from a link", mcp: "Calls by AI apps", mine: "How many it holds is set under this table", listing: "One extension or draft beside the biggest of its term",
};

/** The settings to begin with. How many extensions a list holds is there also when nobody saved it yet. */
const start = (p: AdminLimits): Rules => ({ on: p.rules.on, features: structuredClone(p.rules.features), holds: { ...p.holds } });

export default async function limitsPage() {
  title("Access and limits");
  const page = signal(await load<AdminLimits>(AT)), draft = signal<Rules>(start(page.peek())), sure = signal(false);
  const changed = computed(() => JSON.stringify(draft.value) !== JSON.stringify(start(page.value)));
  const set = (part: Partial<Rules>) => { sure.value = false; save.clear(); draft.value = { ...draft.peek(), ...part }; };
  const put = (f: Feature, who: Who, v: Limit) => set({ features: { ...draft.peek().features, [f]: { ...draft.peek().features[f], [who]: v } } });
  const save = action(() => send<AdminLimits>(AT, draft.peek()), { done: (p) => { data.clear(); page.value = p; draft.value = start(p); sure.value = false; } });
  /** Saving this can stop people who are on the site now. */
  const bites = () => draft.value.on;
  const closed = (who: Who) => FEATURES.filter((f) => draft.value.features[f][who] === 0).length;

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
      <tbody>{() => { page.value; return FEATURES.map((f) => <tr><td><b>{FEATURE[f]}</b>{WHAT[f] && <span class="meta">{WHAT[f]}</span>}</td><Cell f={f} who="visitor" /><Cell f={f} who="member" /><Cell f={f} who="pro" /></tr>); }}</tbody>
    </table></div>,
    <h2>How many extensions fit on My extensions</h2>,
    <div class="adlist"><table class="adlimits adprices"><thead><tr><th>Who</th><th>Extensions</th></tr></thead>
      <tbody>{() => { page.value; return <><Held who="member" /><Held who="pro" /></>; }}</tbody>
    </table></div>,
    <div class="adlimbar">
      {() => (sure.value
        ? <><span>{page.value.rules.on ? "This holds for everybody at once. Save it?" : `This starts to stop people: ${closed("visitor")} features will ask for a login. Turn it on?`}</span><button type="button" class="primary" disabled={() => save.busy.value} onClick={() => save.run()}>{page.value.rules.on ? "Yes, save" : "Yes, turn it on"}</button><button type="button" onClick={() => { sure.value = false; }}>Cancel</button></>
        : <><button type="button" class="primary" disabled={() => !changed.value || save.busy.value} onClick={() => { if (bites()) sure.value = true; else void save.run(); }}>Save</button>
          {changed.value && <button type="button" onClick={() => { save.clear(); draft.value = start(page.peek()); page.value = { ...page.peek() }; }}>Undo the changes</button>}</>)}
      {() => save.error.value && <p class="ferr" role="alert">{save.error.value}</p>}
    </div>,
    <ul class="adlimfoot meta">
      <li>{`The numbers under each setting are of the last ${page.peek().days} days, by one person in one day`}</li>
      <li>{`A saved change holds everywhere within ${page.peek().seconds} seconds`}</li>
      <li>Administrators are never stopped. To see what others see, open the site in a private window</li>
      <li>People without a login are told apart by their network address, so an office or a school shares one count</li>
      <li>The limits per minute against scripts stay on, whatever is set here</li>
    </ul>,
  );
}
