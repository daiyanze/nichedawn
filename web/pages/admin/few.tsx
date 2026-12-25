/** /admin/few: when an extension has few ratings for its users (src/fewset.ts), with how many of the store do. Nothing changes before Save. */
import type { AdminFew, FewSet } from "../../../src/me";
import { action, computed, onCleanup, signal } from "../../../lean";
import { ago } from "../../lib/when";
import { fmt, load, send, show, title } from "../../lib/site";

const AT = "/api/admin/few", PAUSE = 400;
type Num = Exclude<keyof FewSet, "on">;

export default async function fewConditionsPage() {
  title("Few ratings");
  const page = signal(await load<AdminFew>(AT)), draft = signal<FewSet>({ ...page.peek().set });
  /** goes up when the fields are to be filled again */
  const filled = signal(0);
  const same = (a: FewSet, b: FewSet) => (Object.keys(page.peek().first) as (keyof FewSet)[]).every((k) => a[k] === b[k]);
  const changed = computed(() => !same(draft.value, page.value.set));
  /** How many there would be with what is in the fields; null: not counted yet. */
  const would = signal<number | null>(null);
  const attempt = action((set: FewSet) => send<Pick<AdminFew, "count">>(`${AT}-try`, set).then(({ count }) => ({ set, count })), { done: ({ set, count }) => { if (same(set, draft.peek())) would.value = count; } });
  const save = action(() => send<AdminFew>(AT, draft.peek(), { clears: [AT] }), { done: (p) => { page.value = p; fill(p.set); } });
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));
  const put = (part: Partial<FewSet>) => {
    save.clear(); attempt.clear();
    would.value = null; draft.value = { ...draft.peek(), ...part };
    clearTimeout(timer);
    if (changed.peek()) timer = setTimeout(() => void attempt.run(draft.peek()), PAUSE);
  };
  const fill = (s: FewSet) => { put({ ...s }); filled.value++; };
  const { floor, top } = page.peek();
  const Row = ({ of, name, what, unit }: { of: Num; name: string; what: string; unit: string }) => (
    <tr><td><b>{name}</b><span class="meta">{what}</span></td><td><span class="adlimset"><input type="number" min={String(floor[of])} max={String(top[of])} step="1" inputmode="numeric" aria-label={name} value={String(draft.peek()[of])}
      onInput={(e: Event) => put({ [of]: Number((e.target as HTMLInputElement).value) })} /><span class="meta">{unit}</span></span></td></tr>
  );
  const says = (n: number) => `${fmt(n)} extensions in the store have few ratings`;
  show(
    <div class="phead"><h1>Few ratings</h1><span class="meta">{() => (page.value.at ? `Saved ${ago(page.value.at)}` : "Not saved yet: these are the first conditions")}</span></div>,
    <p class="adlimnote" role="status">{() => {
      const now = page.value.count;
      if (now === null) return "Nothing is counted yet: the figures come with the next update of the site";
      if (!changed.value) return says(now);
      if (attempt.error.value) return attempt.error.value;
      return would.value === null ? "Counting…" : `${says(would.value)} with these changes`;
    }}</p>,
    <div class="adlist adports"><table class="adlimits adprices"><thead><tr><th>Condition</th><th>Number</th></tr></thead>
      <tbody>{() => { filled.value; return <>
        <tr><td colspan="2"><b>Show the line about few ratings</b><span class="meta">On the page of the extension, and under its name on the page of a term</span>
          <label class="adsw"><input type="checkbox" role="switch" aria-label="Show the line about few ratings" checked={draft.peek().on} onChange={(e: Event) => put({ on: (e.target as HTMLInputElement).checked })} />
            <span>{() => (draft.value.on ? "Shown" : "Hidden")}</span></label></td></tr>
        <Row of="users" unit="users" name="It has at least" what={`From ${fmt(floor.users)}`} />
        <Row of="share" unit="%" name="Its ratings against the median, at most" what={`From ${floor.share} to ${top.share}. The median of the extensions with half to twice its users`} />
        <Row of="others" unit="extensions" name="The median is taken from at least" what="With fewer of its size in its category, the whole store is used. With fewer there too, nothing is said" />
      </>; }}</tbody>
    </table></div>,
    <div class="adlimbar">
      <button type="button" class="primary" disabled={() => !changed.value || save.busy.value} onClick={() => save.run()}>Save</button>
      {() => changed.value && <button type="button" onClick={() => fill(page.peek().set)}>Undo the changes</button>}
      <button type="button" onClick={() => fill(page.peek().first)}>Fill in the first conditions</button>
      {() => save.error.value && <p class="ferr" role="alert">{save.error.value}</p>}
    </div>,
    <ul class="adlimfoot meta">
      <li>{`A saved change holds within ${page.peek().seconds} seconds. A page somebody has open or opened before can keep the old line for an hour`}</li>
      <li>The line never changes the call or the score of a term</li>
    </ul>,
  );
}
