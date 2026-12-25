/** /admin/alike: what counts as a lookalike of an extension on My extensions (src/alikeset.ts), with how many there would be. Nothing changes before Save. */
import type { AdminAlike, AlikeSet } from "../../../src/me";
import { action, computed, onCleanup, signal } from "../../../lean";
import { ago } from "../../lib/when";
import { fmt, load, send, show, title } from "../../lib/site";

const AT = "/api/admin/alike", PAUSE = 400;
type Num = Exclude<keyof AlikeSet, "on">;

export default async function alikeConditionsPage() {
  title("Lookalikes");
  const page = signal(await load<AdminAlike>(AT)), draft = signal<AlikeSet>({ ...page.peek().set });
  /** goes up when the fields are to be filled again */
  const filled = signal(0);
  const same = (a: AlikeSet, b: AlikeSet) => (Object.keys(page.peek().first) as (keyof AlikeSet)[]).every((k) => a[k] === b[k]);
  const changed = computed(() => !same(draft.value, page.value.set));
  /** How many there would be with what is in the fields; null: not counted yet. */
  const would = signal<AdminAlike["count"]>(null);
  const attempt = action((set: AlikeSet) => send<Pick<AdminAlike, "count">>(`${AT}-try`, set).then(({ count }) => ({ set, count })), { done: ({ set, count }) => { if (same(set, draft.peek())) would.value = count; } });
  const save = action(() => send<AdminAlike>(AT, draft.peek(), { clears: [AT] }), { done: (p) => { page.value = p; fill(p.set); } });
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));
  const put = (part: Partial<AlikeSet>) => {
    save.clear(); attempt.clear();
    would.value = null; draft.value = { ...draft.peek(), ...part };
    clearTimeout(timer);
    if (changed.peek()) timer = setTimeout(() => void attempt.run(draft.peek()), PAUSE);
  };
  const fill = (s: AlikeSet) => { put({ ...s }); filled.value++; };
  const { floor, top } = page.peek();
  const Row = ({ of, name, what, unit }: { of: Num; name: string; what: string; unit: string }) => (
    <tr><td><b>{name}</b><span class="meta">{what}</span></td><td><span class="adlimset"><input type="number" min={String(floor[of])} max={String(top[of])} step="1" inputmode="numeric" aria-label={name} value={String(draft.peek()[of])}
      onInput={(e: Event) => put({ [of]: Number((e.target as HTMLInputElement).value) })} /><span class="meta">{unit}</span></span></td></tr>
  );
  const says = (c: NonNullable<AdminAlike["count"]>) => `${fmt(c.with)} of the ${fmt(c.own)} extensions on people's lists have one`;
  show(
    <div class="phead"><h1>Lookalikes</h1><span class="meta">{() => (page.value.at ? `Saved ${ago(page.value.at)}` : "Not saved yet: these are the first conditions")}</span></div>,
    <p class="adlimnote" role="status">{() => {
      const now = page.value.count;
      if (!now) return "Nothing is compared yet: the list of new extensions comes with the next update of the site";
      if (!changed.value) return says(now);
      if (attempt.error.value) return attempt.error.value;
      return would.value ? `${says(would.value)} with these changes` : "Counting…";
    }}</p>,
    <div class="adlist adports"><table class="adlimits adprices"><thead><tr><th>Condition</th><th>Number</th></tr></thead>
      <tbody>{() => { filled.value; return <>
        <tr><td colspan="2"><b>Look for lookalikes</b><span class="meta">Shown on My extensions and told in the scheduled mail</span>
          <label class="adsw"><input type="checkbox" role="switch" aria-label="Look for lookalikes" checked={draft.peek().on} onChange={(e: Event) => put({ on: (e.target as HTMLInputElement).checked })} />
            <span>{() => (draft.value.on ? "Running" : "Stopped")}</span></label></td></tr>
        <Row of="days" unit="last days" name="Launched in the" what={`Up to ${top.days} days`} />
        <Row of="words" unit="words" name="The name differs by at most" what={`From ${floor.words} to ${top.words}. With 0 only the same name and one letter apart count`} />
        <Row of="alike" unit="%" name="Descriptions are alike from" what="The words both have, against all the words of the two" />
        <Row of="common" unit="names" name="A word is common from" what="In so many names of the store. Counts when every word the two names share is common, as in Video Downloader" />
        <Row of="alikeCommon" unit="%" name="With common words only, alike from" what="Higher than the one above, or everybody with an everyday name hears of others all the time" />
      </>; }}</tbody>
    </table></div>,
    <div class="adlimbar">
      <button type="button" class="primary" disabled={() => !changed.value || save.busy.value} onClick={() => save.run()}>Save</button>
      {() => changed.value && <button type="button" onClick={() => fill(page.peek().set)}>Undo the changes</button>}
      <button type="button" onClick={() => fill(page.peek().first)}>Fill in the first conditions</button>
      {() => save.error.value && <p class="ferr" role="alert">{save.error.value}</p>}
    </div>,
    <ul class="adlimfoot meta">
      <li>{`A saved change holds everywhere within ${page.peek().seconds} seconds`}</li>
      <li>Always left out: extensions of the same publisher, and those launched before the one on the list</li>
    </ul>,
  );
}
