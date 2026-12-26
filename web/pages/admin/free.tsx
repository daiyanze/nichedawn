/** /admin/free: the free trial of new accounts (src/trial.ts), what it changes for them, and giving it to accounts from before. The numbers themselves are on /admin/limits. Nothing changes before Save. */
import type { AdminFree, AdminLimits, Feature, Limit, TrialSet } from "../../../src/me";
import { FEATURES } from "../../../src/features";
import { action, computed, signal } from "../../../lean";
import { FEATURE } from "../../lib/features";
import { me, readMe } from "../../lib/me";
import { ago } from "../../lib/when";
import { BASE, data, fmt, load, send, show, title } from "../../lib/site";

const AT = "/api/admin/free";
const says = (l: Limit) => (l === null ? "No limit" : l === 0 ? "Closed" : `${fmt(l)} a day`);

export default async function freePage() {
  title("Free accounts");
  data.clear(AT);
  const [first, { rules, holds }] = await Promise.all([load<AdminFree>(AT), load<AdminLimits>("/api/admin/limits")]);
  const page = signal(first), draft = signal<TrialSet>({ ...first.set }), sure = signal(false), filled = signal(0);
  const changed = computed(() => draft.value.on !== page.value.set.on || draft.value.days !== page.value.set.days || draft.value.after !== page.value.set.after);
  const good = computed(() => Number.isInteger(draft.value.days) && draft.value.days >= 1 && draft.value.days <= page.value.most);
  const put = (part: Partial<TrialSet>) => { save.clear(); sure.value = false; draft.value = { ...draft.peek(), ...part }; };
  const save = action(() => send<AdminFree>(AT, draft.peek(), { clears: [AT] }), { done: (p) => { page.value = p; draft.value = { ...p.set }; filled.value++; void readMe(); } });
  const give = action(() => send<AdminFree>(`${AT}-all`, { days: page.peek().set.days }), { done: (p) => { data.clear(); page.value = p; sure.value = false; } });
  /** What an account has after the trial: what everybody has, or the uses of a free account. */
  const then = (f: Feature) => rules.features[f][draft.value.after === "pay" ? "visitor" : "member"];
  // what is stopped, or the same before and after, says nothing about the trial
  const rows = () => FEATURES.filter((f) => !rules.off?.includes(f) && rules.features[f].pro !== 0 && then(f) !== rules.features[f].pro);

  show(
    <div class="phead"><h1>Free accounts</h1><span class="meta">{() => (page.value.at ? `Saved ${ago(page.value.at)}` : "Not saved yet: these are the first settings")}</span></div>,
    <div class="adlist"><table class="adlimits adprices adports"><tbody>
      <tr><td><b>Trial for new accounts</b></td><td><label class="adsw"><input type="checkbox" role="switch" aria-label="Trial for new accounts" checked={() => draft.value.on} onChange={(e: Event) => put({ on: (e.target as HTMLInputElement).checked })} /><span>{() => (draft.value.on ? "On" : "Off")}</span></label></td></tr>
      <tr class={() => ({ adoff: !draft.value.on })}><td><b>Days</b></td><td><span class="adlimset">{() => { filled.value; return <input type="number" min="1" max={String(first.most)} step="1" inputmode="numeric" aria-label="Days" disabled={() => !draft.value.on} value={String(draft.peek().days)} onInput={(e: Event) => put({ days: Number((e.target as HTMLInputElement).value) })} />; }}</span></td></tr>
      <tr><td><b>After the trial</b></td><td><span class="adseg" role="group" aria-label="After the trial">{([["pay", "Pro only"], ["free", "Free uses"]] as const).map(([k, name]) => <button type="button" aria-pressed={() => String(draft.value.after === k)} onClick={() => put({ after: k })}>{name}</button>)}</span></td></tr>
    </tbody></table></div>,
    <>{() => draft.value.after === "pay" && !me.value.selling && <p class="ferr" role="alert">Pro is not on sale to everybody, so whoever's trial ends has nothing to buy. <a href={`${BASE}/admin/pro`}>Open the sale</a></p>}</>,
    <div class="adlimbar">
      <button type="button" class="primary" disabled={() => !changed.value || !good.value || save.busy.value} onClick={() => save.run()}>Save</button>
      {() => changed.value && <button type="button" onClick={() => { put({ ...page.peek().set }); filled.value++; }}>Undo the changes</button>}
      {() => (save.error.value || !good.value) && <p class="ferr" role="alert">{save.error.value || `Give a whole number of days from 1 to ${first.most}.`}</p>}
    </div>,
    <h2>What a new account gets</h2>,
    <div class="adlist"><table class="adlimits adprices">
      <thead><tr><th>Feature</th><th>{() => (draft.value.on ? "During the trial" : "Trial")}</th><th>After it</th></tr></thead>
      <tbody>
        {() => rows().map((f) => <tr><td><b>{FEATURE[f]}</b></td><td><span class="adlimwho">During the trial</span>{() => (draft.value.on ? says(rules.features[f].pro) : "–")}</td><td><span class="adlimwho">After it</span>{then(f) === 0 && draft.value.after === "pay" ? "Needs Pro" : says(then(f))}</td></tr>)}
        <tr><td><b>Extensions on My extensions</b></td><td><span class="adlimwho">During the trial</span>{() => (draft.value.on ? String(holds.pro) : "–")}</td><td><span class="adlimwho">After it</span>{() => (draft.value.after === "pay" && rules.features.mine.visitor === 0 ? "Needs Pro" : String(holds.member))}</td></tr>
      </tbody>
    </table></div>,
    <p><a class="linkbtn" href={`${BASE}/admin/limits`}>Change the numbers</a></p>,
    <h2>Who has a trial</h2>,
    <div class="adlist"><table class="adlimits adprices adports"><tbody>
      <tr><td><b>In their trial</b></td><td class="n">{() => fmt(page.value.running)}</td></tr>
      <tr><td><b>Trial over</b></td><td class="n">{() => fmt(page.value.over)}</td></tr>
      <tr><td><b>Never had one</b></td><td class="n">{() => fmt(page.value.without)}</td></tr>
    </tbody></table></div>,
    <>{() => page.value.without > 0 && page.value.set.on && (
      <p class="acts">{sure.value
        ? <><span>{`${fmt(page.value.without)} ${page.value.without === 1 ? "account" : "accounts"} will have the limits of Pro for ${page.value.set.days} ${page.value.set.days === 1 ? "day" : "days"} from now. Give it?`}</span><button type="button" class="primary" disabled={() => give.busy.value} onClick={() => give.run()}>Yes, give it</button><button type="button" onClick={() => { sure.value = false; }}>Cancel</button></>
        : <button type="button" onClick={() => { sure.value = true; }}>{`Give them ${page.value.set.days} ${page.value.set.days === 1 ? "day" : "days"}`}</button>}</p>
    )}</>,
    <>{() => give.error.value && <p class="ferr" role="alert">{give.error.value}</p>}</>,
    <ul class="adlimfoot meta">
      <li>Trials that are running keep the days they were given</li>
      {() => draft.value.after === "pay" && <li>After the trial an account can still use what is open without a login</li>}
      {() => page.value.without > 0 && <li>Accounts that never had a trial keep their free uses until you give them one</li>}
      <li><a href={`${BASE}/admin/sponsors?tab=plans`}>Whether they see sponsors</a></li>
      <li>All free accounts behind one connection also count together, during the trial too</li>
    </ul>,
  );
}
