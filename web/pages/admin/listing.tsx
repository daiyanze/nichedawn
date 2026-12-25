/** /admin/listing: what the listing check goes by, and which rules of the store a draft is checked for (src/listset.ts, src/draft.ts). Nothing changes before Save. */
import { RULES, RULE_IDS } from "../../../src/draft";
import type { AdminListing, ListNumbers, ListSet } from "../../../src/me";
import { action, computed, signal } from "../../../lean";
import { ago } from "../../lib/when";
import { load, send, show, title } from "../../lib/site";

const AT = "/api/admin/listing";

export default async function listingConditionsPage() {
  title("Listing checks");
  const page = signal(await load<AdminListing>(AT)), draft = signal<ListSet>(structuredClone(page.peek().set));
  /** goes up when the fields are to be filled again */
  const filled = signal(0);
  const save = action(() => send<AdminListing>(AT, draft.peek(), { clears: [AT, "/api/listing/set"] }), { done: (p) => { page.value = p; fill(p.set); } });
  const changed = computed(() => JSON.stringify(sorted(draft.value)) !== JSON.stringify(sorted(page.value.set)));
  const sorted = (s: ListSet) => Object.entries(s).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, k === "off" ? RULE_IDS.filter((id) => s.off.includes(id)) : v]);
  const put = (part: Partial<ListSet>) => { save.clear(); draft.value = { ...draft.peek(), ...part }; };
  const fill = (s: ListSet) => { put(structuredClone(s)); filled.value++; };
  const { floor, top } = page.peek();
  const Num = ({ of, name, what, unit }: { of: keyof ListNumbers; name: string; what: string; unit: string }) => (
    <tr><td><b>{name}</b><span class="meta">{what}</span></td><td><span class="adlimset"><input type="number" min={String(floor[of])} max={String(top[of])} step="1" inputmode="numeric" aria-label={name} value={String(draft.peek()[of])}
      onInput={(e: Event) => put({ [of]: Number((e.target as HTMLInputElement).value) })} /><span class="meta">{unit}</span></span></td></tr>
  );
  const Lines = ({ of, name, what }: { of: "slow" | "slowHosts"; name: string; what: string }) => (
    <tr class="adlines"><td colspan="2"><b>{name}</b><span class="meta">{what}</span><textarea rows="4" spellcheck="false" translate="no" aria-label={name} value={draft.peek()[of].join("\n")}
      onInput={(e: Event) => put({ [of]: (e.target as HTMLTextAreaElement).value.split("\n").map((x) => x.trim()).filter(Boolean) })}></textarea></td></tr>
  );
  show(
    <div class="phead"><h1>Listing checks</h1><span class="meta">{() => (page.value.at ? `Saved ${ago(page.value.at)}` : "Not saved yet: these are the first conditions")}</span></div>,
    <div class="adlist adports"><table class="adlimits adprices"><thead><tr><th>Condition</th><th>Number</th></tr></thead>
      <tbody>{() => { filled.value; return <>
        <Num of="others" unit="extensions" name="Compared with at most" what="The biggest that have the term in their name or summary" />
        <Num of="enough" unit="extensions" name="Known in at least" what="A part, such as permissions, is compared once it is known of so many" />
        <Num of="every" unit="%" name="Every site stands out below" what="When fewer of the others ask for access to every site" />
        <Num of="few" unit="%" name="A permission stands out below" what="When fewer of the others ask for it" />
        <Num of="repeats" unit="times" name="A word can come up" what="In the description of a draft. The store's own rule says 5" />
        <Lines of="slow" name="Make the review longer" what="Permissions, one a line. Google names tabs and downloads" />
        <Lines of="slowHosts" name="Make it longer together with sites" what="Permissions, one a line. Google names cookies and webRequest" />
      </>; }}</tbody>
    </table>
    <table class="adlimits adprices adfeats"><thead><tr><th>Rule for a draft</th><th>State</th></tr></thead>
      <tbody>{() => { filled.value; return RULE_IDS.map((id) => (
        <tr><td><b>{RULES[id].what}</b><span class="meta">{RULES[id].state === "fix" ? "Shown as something to fix" : "Shown as worth a look"}</span></td>
          <td><label class="adsw"><input type="checkbox" role="switch" aria-label={RULES[id].what} checked={!draft.peek().off.includes(id)} onChange={(e: Event) => { const on = (e.target as HTMLInputElement).checked; put({ off: RULE_IDS.filter((x) => (x === id ? !on : draft.peek().off.includes(x))) }); }} /><span>{() => (draft.value.off.includes(id) ? "Not checked" : "Checked")}</span></label></td></tr>
      )); }}</tbody>
    </table></div>,
    <div class="adlimbar">
      <button type="button" class="primary" disabled={() => !changed.value || save.busy.value} onClick={() => save.run()}>Save</button>
      {() => changed.value && <button type="button" onClick={() => fill(page.peek().set)}>Undo the changes</button>}
      <button type="button" onClick={() => fill(page.peek().first)}>Fill in the first conditions</button>
      {() => save.error.value && <p class="ferr" role="alert">{save.error.value}</p>}
    </div>,
    <ul class="adlimfoot meta"><li>{`A saved change holds everywhere within ${page.peek().seconds} seconds`}</li></ul>,
  );
}
