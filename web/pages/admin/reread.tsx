/** /admin/reread: how often the scan reads extensions again (src/reread.ts), with the pages a day that takes and the words people get to read. Nothing changes before Save. */
import type { AdminReread, RereadSet } from "../../../src/me";
import { lateSays, loadOf, planSays, readRereadSet, tooMuch } from "../../../src/reread";
import { action, computed, signal } from "../../../lean";
import { readMe } from "../../lib/me";
import { ago } from "../../lib/when";
import { fmt, load, send, show, title } from "../../lib/site";

const AT = "/api/admin/reread";
type Num = Exclude<keyof RereadSet, "on">;

export default async function rereadPage() {
  title("Reading again");
  const page = signal(await load<AdminReread>(AT)), draft = signal<RereadSet>({ ...page.peek().set });
  /** goes up when the fields are to be filled again */
  const filled = signal(0);
  const changed = computed(() => (Object.keys(page.peek().first) as (keyof RereadSet)[]).some((k) => draft.value[k] !== page.value.set[k]));
  const { floor, top, ages, last, minutes } = page.peek();
  const wrong = computed(() => { const s = readRereadSet(draft.value); return typeof s === "string" ? s : tooMuch(s, ages); });
  /** Pages a day of each tier; null while there is nothing to count with. */
  const loads = computed(() => (ages && typeof readRereadSet(draft.value) !== "string" ? (draft.value.on ? loadOf(draft.value, ages) : [0, 0, 0]) : null));
  const sum = () => loads.value?.reduce((a, b) => a + b, 0) ?? null;
  /** Minutes this would take at the pace of the last scan. */
  const would = () => { const n = sum(); return n && last?.pages ? Math.round((n / last.pages) * last.minutes) : null; };
  const save = action(() => send<AdminReread>(AT, draft.peek(), { clears: [AT] }), { done: (p) => { page.value = p; fill(p.set); void readMe(); } });
  const put = (part: Partial<RereadSet>) => { save.clear(); draft.value = { ...draft.peek(), ...part }; };
  const fill = (s: RereadSet) => { put({ ...s }); filled.value++; };

  const Field = ({ of, name, unit = "days apart", before }: { of: Num; name: string; unit?: string; before?: string }) => (
    <span class="adlimset">{before && <span class="meta">{before}</span>}<input type="number" min={String(floor[of])} max={String(top[of])} step="1" inputmode="numeric" aria-label={name} title={`${fmt(floor[of])} to ${fmt(top[of])}`} disabled={() => !draft.value.on}
      value={String(draft.peek()[of])} onInput={(e: Event) => put({ [of]: Number((e.target as HTMLInputElement).value) })} /><span class="meta">{unit}</span></span>
  );
  const Share = ({ i }: { i: number }) => (
    <td class="adload">{() => (loads.value ? <><span class="meter wide" aria-hidden="true"><i style={`width:${Math.min(100, (loads.value[i] / draft.value.max) * 100)}%`} /></span><span class="n">{fmt(loads.value[i])}</span></> : "–")}</td>
  );

  show(
    <div class="phead"><h1>Reading again</h1><span class="meta">{() => (page.value.at ? `Saved ${ago(page.value.at)}` : "Not saved yet: these are the first conditions")}</span></div>,
    <label class="adsw"><input type="checkbox" role="switch" aria-label="Read extensions again" checked={() => draft.value.on} onChange={(e: Event) => put({ on: (e.target as HTMLInputElement).checked })} />
      <span>{() => (draft.value.on ? "Running" : "Stopped")}</span></label>,
    <div class="adlist adreread"><table class="adlimits adprices"><thead><tr><th>Age</th><th>Read every</th><th>Pages a day</th></tr></thead>
      <tbody class={() => ({ adoff: !draft.value.on })}>{() => { filled.value; return <>
        <tr><td><Field of="young" name="First age" before="Up to" unit="days old" /></td><td><Field of="youngEvery" name="First age, read every" /></td><Share i={0} /></tr>
        <tr><td><Field of="mid" name="Second age" before="Up to" unit="days old" /></td><td><Field of="midEvery" name="Second age, read every" /></td><Share i={1} /></tr>
        <tr><td>Older</td><td><Field of="every" name="Older, read every" /></td><Share i={2} /></tr>
        <tr class="adsum"><td>In all</td><td><Field of="max" name="Most pages a day" before="At most" unit="pages" /></td><td class="adload">{() => {
          const n = sum(), over = n !== null && n > draft.value.max;
          return n === null ? "–" : <><span class={{ meter: true, wide: true, over }} aria-hidden="true"><i style={`width:${Math.min(100, (n / draft.value.max) * 100)}%`} /></span><span class="n">{fmt(n)}</span></>;
        }}</td></tr>
      </>; }}</tbody>
    </table></div>,
    last && <p class={() => ({ meta: true, adtime: true, over: changed.value && (would() ?? 0) > minutes })}>{() => {
      const took = Math.round(last.minutes);
      return changed.value && would() !== null ? `About ${would()} of at most ${minutes} minutes, at the pace of the last scan` : `${fmt(last.pages)} pages in ${took} minutes in the last scan, of at most ${minutes}`;
    }}</p>,
    <h2>What people read</h2>,
    <div class="card adsays"><p>{() => (typeof readRereadSet(draft.value) === "string" ? "–" : planSays(draft.value))}</p><p class="meta">{() => (typeof readRereadSet(draft.value) === "string" ? "" : lateSays(draft.value))}</p></div>,
    <div class="adlimbar">
      <button type="button" class="primary" disabled={() => !changed.value || !!wrong.value || save.busy.value} onClick={() => save.run()}>Save</button>
      {() => changed.value && <button type="button" onClick={() => fill(page.peek().set)}>Undo the changes</button>}
      <button type="button" onClick={() => fill(page.peek().first)}>Fill in the first conditions</button>
      {() => (wrong.value || save.error.value) && <p class="ferr" role="alert">{wrong.value || save.error.value}</p>}
    </div>,
    <ul class="adlimfoot meta">
      <li>{`The texts change within ${page.peek().seconds} seconds, the reading with the next daily scan`}</li>
      <li>New extensions, and the ones people follow or have on their lists, are read every day either way</li>
    </ul>,
  );
}
