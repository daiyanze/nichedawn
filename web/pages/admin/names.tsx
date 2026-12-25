/** /admin/names: what the name check goes by (src/nameset.ts). Nothing changes before Save. */
import type { AdminNames, NameSet } from "../../../src/me";
import { action, computed, signal } from "../../../lean";
import { ago } from "../../lib/when";
import { load, send, show, title } from "../../lib/site";

const AT = "/api/admin/names";

export default async function nameConditionsPage() {
  title("Name checks");
  const page = signal(await load<AdminNames>(AT)), draft = signal<NameSet>(structuredClone(page.peek().set));
  /** goes up when the fields are to be filled again */
  const filled = signal(0);
  const save = action(() => send<AdminNames>(AT, draft.peek(), { clears: [AT] }), { done: (p) => { page.value = p; fill(p.set); } });
  const changed = computed(() => (["words", "users", "brands"] as const).some((k) => JSON.stringify(draft.value[k]) !== JSON.stringify(page.value.set[k])));
  const put = (part: Partial<NameSet>) => { save.clear(); draft.value = { ...draft.peek(), ...part }; };
  const fill = (s: NameSet) => { put(structuredClone(s)); filled.value++; };
  const { floor, top } = page.peek();
  const Num = ({ of, name, what, unit }: { of: "words" | "users"; name: string; what: string; unit: string }) => (
    <tr><td><b>{name}</b><span class="meta">{what}</span></td><td><span class="adlimset"><input type="number" min={String(floor[of])} max={String(top[of])} step="1" inputmode="numeric" aria-label={name} value={String(draft.peek()[of])}
      onInput={(e: Event) => put({ [of]: Number((e.target as HTMLInputElement).value) })} /><span class="meta">{unit}</span></span></td></tr>
  );
  show(
    <div class="phead"><h1>Name checks</h1><span class="meta">{() => (page.value.at ? `Saved ${ago(page.value.at)}` : "Not saved yet: these are the first conditions")}</span></div>,
    <div class="adlist adports"><table class="adlimits adprices"><thead><tr><th>Condition</th><th>Number</th></tr></thead>
      <tbody>{() => { filled.value; return <>
        <Num of="words" unit="words" name="A close name differs by at most" what={`From ${floor.words} to ${top.words}. With 0 only the same name and one letter apart count`} />
        <Num of="users" unit="users" name="A close name counts from" what="Smaller ones are left out. The same name always counts" />
        <tr class="adlines"><td colspan="2"><b>Brands</b><span class="meta">One a line, written as the owner writes it. Leave out everyday words such as Zoom or Teams</span><textarea rows="16" spellcheck="false" translate="no" aria-label="Brands" value={draft.peek().brands.join("\n")}
          onInput={(e: Event) => put({ brands: (e.target as HTMLTextAreaElement).value.split("\n").map((x) => x.trim()).filter(Boolean) })}></textarea></td></tr>
      </>; }}</tbody>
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
