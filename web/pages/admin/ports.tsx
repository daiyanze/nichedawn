/** /admin/ports: the conditions of both lists of Port gaps (src/portset.ts), with how long each list would be. Nothing changes before Save. */
import type { AdminPorts, PortCounts, PortSet } from "../../../src/me";
import { action, computed, onCleanup, signal } from "../../../lean";
import { ago } from "../../lib/when";
import { data, fmt, load, send, show, title } from "../../lib/site";

const AT = "/api/admin/ports", PAUSE = 400;
type Side = keyof PortSet;
type Num<S extends Side> = { [K in keyof PortSet[S]]: PortSet[S][K] extends number ? K : never }[keyof PortSet[S]] & string;

export default async function portConditionsPage() {
  title("Port gaps");
  const page = signal(await load<AdminPorts>(AT)), draft = signal<PortSet>(structuredClone(page.peek().set));
  /** goes up when the fields are to be filled again */
  const filled = signal(0);
  const same = (a: PortSet, b: PortSet) => JSON.stringify(a) === JSON.stringify(b);
  // the saved ones can hold their parts in another order than the first ones
  const changed = computed(() => (["firefox", "chrome"] as const).some((s) => Object.entries(draft.value[s]).some(([k, v]) => JSON.stringify(v) !== JSON.stringify((page.value.set[s] as Record<string, unknown>)[k]))));
  /** How long the lists would be with what is in the fields; null: not counted yet. */
  const would = signal<PortCounts | null>(null);
  const attempt = action((set: PortSet) => send<PortCounts>("/api/admin/ports-try", set).then((c) => ({ set, c })), { done: ({ set, c }) => { if (same(set, draft.peek())) would.value = c; } });
  const save = action(() => send<AdminPorts>(AT, draft.peek()), { done: (p) => { data.clear(); page.value = p; fill(p.set); } });
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));
  const set = (next: PortSet) => {
    save.clear(); attempt.clear();
    would.value = null; draft.value = next;
    clearTimeout(timer);
    if (changed.peek()) timer = setTimeout(() => void attempt.run(draft.peek()), PAUSE);
  };
  const fill = (s: PortSet) => { set(structuredClone(s)); filled.value++; };
  const put = <S extends Side>(side: S, part: Partial<PortSet[S]>) => set({ ...draft.peek(), [side]: { ...draft.peek()[side], ...part } });

  const Row = <S extends Side>({ side, name, of, what, min, max = page.peek().most, unit }: { side: S; name: string; of: Num<S>; what: string; min: number; max?: number; unit: string }) => (
    <tr><td><b>{name}</b><span class="meta">{what}</span></td><td><span class="adlimset"><input type="number" min={String(min)} max={String(max)} step="1" inputmode="numeric" aria-label={name} value={String(draft.peek()[side][of])}
      onInput={(e: Event) => put(side, { [of]: Number((e.target as HTMLInputElement).value) } as Partial<PortSet[S]>)} /><span class="meta">{unit}</span></span></td></tr>
  );
  const Lines = ({ name, of, what }: { name: string; of: "words" | "skip"; what: string }) => (
    <tr class="adlines"><td colspan="2"><b>{name}</b><span class="meta">{what}</span><textarea rows={of === "words" ? "6" : "3"} spellcheck="false" translate="no" aria-label={name} value={draft.peek().chrome[of].join("\n")}
      onInput={(e: Event) => put("chrome", { [of]: (e.target as HTMLTextAreaElement).value.split("\n").map((x) => x.trim()).filter(Boolean) })}></textarea></td></tr>
  );
  const Count = ({ side }: { side: Side }) => (
    <p class="adlimnote" role="status">{() => {
      const now = page.value.counts[side], then = would.value?.[side];
      if (now === null) return "Nothing is compared yet: the list comes with the next daily read";
      if (!changed.value) return `The list shows ${fmt(now)} now`;
      if (attempt.error.value) return attempt.error.value;
      return then === undefined || then === null ? `The list shows ${fmt(now)} now. Counting…` : `The list shows ${fmt(now)} now, and ${fmt(then)} with these changes`;
    }}</p>
  );
  const { floor } = page.peek();

  show(
    <div class="phead"><h1>Port gaps</h1><span class="meta">{() => (page.value.at ? `Saved ${ago(page.value.at)}` : "Not saved yet: these are the first conditions")}</span></div>,
    <h2>Missing on Chrome</h2>,
    <Count side="chrome" />,
    <div class="adlist adports"><table class="adlimits adprices"><thead><tr><th>Condition</th><th>Number</th></tr></thead>
      <tbody>{() => { filled.value; return <>
        <Row side="chrome" of="users" min={floor.users} unit="users" name="Users on Firefox, at least" what={`${fmt(floor.users)} is the lowest: smaller ones are not compared`} />
        <Row side="chrome" of="sameUsers" min={floor.chrome} unit="users" name="Same name on Chrome counts from" what="A Chrome extension of the same name or website with fewer users does not stand in the way" />
        <Row side="chrome" of="alikeUsers" min={floor.chrome} unit="users" name="Similar one on Chrome counts from" what="A Chrome extension with a similar description and fewer users does not stand in the way" />
        <Row side="chrome" of="alike" min={floor.alike} max={100} unit="%" name="Descriptions are similar from" what={`From ${floor.alike} to 100. A lower number finds more of them similar, so the list gets shorter`} />
        <tr><td colspan="2"><b>Extensions that hold up requests</b><span class="meta">On Chrome that part has to be written anew</span>
          <label class="adsw"><input type="checkbox" role="switch" aria-label="Extensions that hold up requests" checked={draft.peek().chrome.blocking} onChange={(e: Event) => put("chrome", { blocking: (e.target as HTMLInputElement).checked })} />
            <span>{() => (draft.value.chrome.blocking ? "Listed" : "Left out")}</span></label></td></tr>
        <Lines of="words" name="Words that leave an extension out" what="One a line. In its name or its description, also as the beginning of a word" />
        <Lines of="skip" name="Extensions to leave out" what="One a line: the address on addons.mozilla.org, or the last part of it" />
      </>; }}</tbody>
    </table></div>,
    <h2>Missing on Firefox</h2>,
    <Count side="firefox" />,
    <div class="adlist adports"><table class="adlimits adprices"><thead><tr><th>Condition</th><th>Number</th></tr></thead>
      <tbody>{() => { filled.value; return <>
        <Row side="firefox" of="chromeUsers" min={1} unit="users" name="Biggest one on Chrome has at least" what="Among the extensions with the term" />
        <Row side="firefox" of="otherUsers" min={1} unit="users" name="Biggest one on Firefox has fewer than" what="Among the extensions with the term. None at all counts too" />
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
      <li>Always left out: downloaders, VPNs and other restricted categories, and extensions that need what Chrome does not have</li>
    </ul>,
  );
}
