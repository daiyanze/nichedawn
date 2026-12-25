/** /admin/sites: what the page Sites goes by (src/siteset.ts), with how many websites would count as having few extensions. Nothing changes before Save. */
import type { AdminSites, SiteSet } from "../../../src/me";
import { action, computed, onCleanup, signal } from "../../../lean";
import { ago } from "../../lib/when";
import { data, fmt, load, send, show, title } from "../../lib/site";

const AT = "/api/admin/sites", PAUSE = 400;
type Num = Exclude<keyof SiteSet, "skip">;

export default async function siteConditionsPage() {
  title("Extensions by website");
  const page = signal(await load<AdminSites>(AT)), draft = signal<SiteSet>({ ...page.peek().set });
  /** goes up when the fields are to be filled again */
  const filled = signal(0);
  const same = (a: SiteSet, b: SiteSet) => (Object.keys(page.peek().first) as (keyof SiteSet)[]).every((k) => String(a[k]) === String(b[k]));
  const changed = computed(() => !same(draft.value, page.value.set));
  /** How many there would be with what is in the fields; null: not counted yet. */
  const would = signal<number | null>(null);
  const attempt = action((set: SiteSet) => send<Pick<AdminSites, "count">>(`${AT}-try`, set).then(({ count }) => ({ set, count })), { done: ({ set, count }) => { if (same(set, draft.peek())) would.value = count; } });
  const save = action(() => send<AdminSites>(AT, draft.peek()), { done: (p) => { data.clear(); page.value = p; fill(p.set); } });
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));
  const put = (part: Partial<SiteSet>) => {
    save.clear(); attempt.clear();
    would.value = null; draft.value = { ...draft.peek(), ...part };
    clearTimeout(timer);
    if (changed.peek()) timer = setTimeout(() => void attempt.run(draft.peek()), PAUSE);
  };
  const fill = (s: SiteSet) => { put({ ...s }); filled.value++; };
  const { floor, top } = page.peek();
  const Row = ({ of, name, what, unit }: { of: Num; name: string; what: string; unit: string }) => (
    <tr><td><b>{name}</b><span class="meta">{what}</span></td><td><span class="adlimset"><input type="number" min={String(floor[of])} max={String(top[of])} step="1" inputmode="numeric" aria-label={name} value={String(draft.peek()[of])}
      onInput={(e: Event) => put({ [of]: Number((e.target as HTMLInputElement).value) })} /><span class="meta">{unit}</span></span></td></tr>
  );
  const says = (n: number) => `${fmt(n)} websites have many users and few extensions`;
  const Read = () => {
    const { read, store, set } = page.value, pc = store ? Math.floor((read / store) * 100) : 0;
    return store ? <div class="siteread adsite"><span class="fewbar" aria-hidden="true"><i style={`width:${pc}%`} /></span><span class="meta">{`${fmt(read)} of ${fmt(store)} extensions read, ${pc}%`}</span>{pc < set.ready && <span class="meta">The list is still closed</span>}</div> : null;
  };
  show(
    <div class="phead"><h1>Extensions by website</h1><span class="meta">{() => (page.value.at ? `Saved ${ago(page.value.at)}` : "Not saved yet: these are the first conditions")}</span></div>,
    () => <Read />,
    <p class="adlimnote" role="status">{() => {
      const now = page.value.count;
      if (now === null) return "Nothing is counted yet: the figures come with the next daily read";
      if (!changed.value) return says(now);
      if (attempt.error.value) return attempt.error.value;
      return would.value === null ? "Counting…" : `${says(would.value)} with these changes`;
    }}</p>,
    <div class="adlist adports"><table class="adlimits adprices"><thead><tr><th>Condition</th><th>Number</th></tr></thead>
      <tbody>{() => { filled.value; return <>
        <Row of="users" unit="users" name="Few extensions: users, at least" what={`Of all the extensions of the website together, from ${fmt(floor.users)}`} />
        <Row of="most" unit="extensions" name="Few extensions: extensions, at most" what="A website whose biggest extension is its own is left out" />
        <Row of="ready" unit="%" name="The list opens once this much is read" what="Before that, a website can look open only because its extensions are not read yet" />
        <Row of="stale" unit="days" name="The biggest is marked after no update for" what="On the page of one website" />
        <Row of="grow" unit="%" name="Growing means at least" what="More users than 30 days ago, and 10 more at least" />
        <Row of="wide" unit="websites" name="Made for none when it names more than" what="Holds from the next daily count" />
        <tr class="adlines"><td colspan="2"><b>Websites to leave out of the lists</b><span class="meta">One a line, as in googleapis.com. Looking one up still works</span><textarea rows="8" spellcheck="false" translate="no" aria-label="Websites to leave out of the lists" value={draft.peek().skip.join("\n")}
          onInput={(e: Event) => put({ skip: (e.target as HTMLTextAreaElement).value.split("\n").map((x) => x.trim()).filter(Boolean) })}></textarea></td></tr>
      </>; }}</tbody>
    </table></div>,
    <div class="adlimbar">
      <button type="button" class="primary" disabled={() => !changed.value || save.busy.value} onClick={() => save.run()}>Save</button>
      {() => changed.value && <button type="button" onClick={() => fill(page.peek().set)}>Undo the changes</button>}
      <button type="button" onClick={() => fill(page.peek().first)}>Fill in the first conditions</button>
      {() => save.error.value && <p class="ferr" role="alert">{save.error.value}</p>}
    </div>,
    <ul class="adlimfoot meta">
      <li>{`A saved change holds everywhere within ${page.peek().seconds} seconds. Whoever has the list open can see the old one for up to an hour`}</li>
    </ul>,
  );
}
