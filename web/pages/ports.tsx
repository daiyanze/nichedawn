/**
 * /ports: what one browser's store has and the other's lacks, a way at a time: terms with users on Chrome and next to nothing on
 * Firefox, and (?to=chrome) extensions with users on Firefox that Chrome has nothing like. The Worker gives a page of them (src/lists.ts).
 */
import type { PortInsAnswer, PortsAnswer } from "../../src/lists";
import type { PortIn, PortWay } from "../../src/portins";
import { storeUrl, STORE_LABEL, type TermStore } from "../../src/stores";
import { effect, setQuery, signal, untrack } from "../../lean";
import { askRows, dataTable, type Col } from "../components/datatable";
import { Help, VerdictChip } from "../components/ui";
import { fmt, kept, q, show, title } from "../lib/site";

type To = "firefox" | "chrome";
const NAMES: Record<To, string> = { firefox: "Missing on Firefox", chrome: "Missing on Chrome" };
/** What the list is made of, with the numbers an administrator set (src/portset.ts). */
const termsNote = ({ chromeUsers, otherUsers }: PortsAnswer["set"]) => `Terms of the latest Chrome scan whose biggest Chrome extension has ${fmt(chromeUsers)} users or more, while another browser's store has no extension with the term, or none with ${fmt(otherUsers)} users.`;
const extensionsNote = ({ users, sameUsers, alikeUsers }: PortInsAnswer["set"]) => `Extensions with ${fmt(users)} users or more on Firefox, while Chrome has none of that name with ${fmt(sameUsers)} users and none with ${fmt(alikeUsers)} users that describes itself alike. Each is a lead: search the Chrome store for what it does before you build.`;
const NONE: Record<To, string> = {
  firefox: "None yet: the other stores are compared after the next daily read.",
  chrome: "None yet: the two stores are compared after the next daily read.",
};
const WAY: Record<PortWay, string> = { same: "Same permissions", blocking: "Rewrite blocking" };

const TERMS: Col<TermStore>[] = [
  { key: "term", label: "term", type: "text", cell: (r) => <a class="t" href={`/term?t=${q(r.term)}`}>{r.term}</a> },
  { key: "verdict", label: "on Chrome", type: "cat", cell: (r) => (r.verdict ? <VerdictChip v={r.verdict} /> : "") },
  { key: "chrome", label: "Chrome leader's users", type: "num", num: true, cell: (r) => fmt(r.chrome_users ?? 0) },
  { key: "store", label: "open in", type: "cat", cell: (r) => <span translate="no">{STORE_LABEL[r.store] ?? r.store}</span> },
  { key: "n", label: "extensions there", type: "num", num: true, cell: (r) => fmt(r.n) },
  { key: "leader", label: "biggest there", type: "text", cell: (r) => (r.leader && r.leader_slug ? <a href={storeUrl(r.store, r.leader_slug)} translate="no">{r.leader.slice(0, 50)}</a> : "") },
  { key: "users", label: "its users", type: "num", num: true, cell: (r) => (r.n ? fmt(r.leader_users ?? 0) : "") },
];
const EXTENSIONS: Col<PortIn>[] = [
  { key: "name", label: "Firefox extension", type: "text", cell: (r) => <div class="portin" translate="no"><a class="t" href={storeUrl("firefox", r.slug)}>{r.name}</a><p class="meta">{r.summary}</p></div> },
  { key: "users", label: "users", type: "num", num: true, cell: (r) => fmt(r.users) },
  { key: "updated", label: "last update", type: "date", cell: (r) => <span class="mono nw">{r.updated ?? ""}</span> },
  { key: "way", label: "to port it", type: "cat", choice: (v) => WAY[v as PortWay] ?? v, cell: (r) => <span class="nw">{WAY[r.way]}</span> },
  { key: "near", label: "nearest on Chrome", type: "text", cell: (r) => (r.near_id ? <div class="portin"><a href={`/item?id=${r.near_id}`} translate="no">{r.near}</a><p class="meta">{`${fmt(r.near_users ?? 0)} users`}</p></div> : "") },
];

export default function portsPage() {
  title("Port gaps");
  const want = new URLSearchParams(location.search).get("to") ?? kept.get("portsto");
  const to = signal<To>(want === "chrome" ? "chrome" : "firefox");
  effect(() => kept.set("portsto", to.value));
  const shown = signal(""), note = signal("");
  const open = (v: To) => {
    if (v === to.value) return;
    setQuery({ to: v });
    shown.value = note.value = "";
    to.value = v;
  };
  const Tab = ({ v }: { v: To }) => <button type="button" role="tab" aria-pressed={() => String(to.value === v)} aria-selected={() => String(to.value === v)} onClick={() => open(v)}>{NAMES[v]}</button>;
  show(
    <h1>Port gaps<Help><p>Missing on Firefox: the other store's extensions are matched on the words of the term, in the name or the summary. Firefox is read whole once a day from Mozilla's add-ons API.</p><p>Missing on Chrome: left out are extensions that need what Chrome does not have (containers, themes, a program on the computer), downloaders, VPNs and other restricted categories, and names without Latin letters, which cannot be compared.</p><p>Rewrite blocking: it stops or changes requests as they happen. Chrome allows that only through rules set beforehand (declarativeNetRequest).</p></Help></h1>,
    <section class="home">
      <div class="seg hometabs" role="tablist" aria-label="Store">{(["firefox", "chrome"] as const).map((v) => <Tab v={v} />)}</div>
      {() => {
        const v = to.value, host = <div class="homeview"></div> as HTMLElement;
        const none = (day: string | null) => host.replaceChildren(<p class="meta note">{day ? "Nothing meets these conditions at the moment." : NONE[v]}</p>);
        const count = (a: { total: number; day: string | null }, matched: number, filtered: boolean) => {
          if (!a.total) none(a.day);
          else shown.value = filtered ? `${fmt(matched)} of ${fmt(a.total)} match` : v === "firefox" ? `${fmt(a.total)} open, other stores read ${a.day}` : `${fmt(a.total)} extensions, read ${a.day}`;
        };
        const table = untrack(() => {
          if (v === "firefox") {
            let got!: PortsAnswer;
            return dataTable<TermStore>(host, { cols: TERMS, order: "chrome", dir: "desc", empty: "No term passes these filters.", load: askRows<TermStore, PortsAnswer>("/api/ports", (a) => { got = a; note.value = termsNote(a.set); }), loaded: (p, f) => count(got, p.matched, f) });
          }
          let got!: PortInsAnswer;
          return dataTable<PortIn>(host, { cols: EXTENSIONS, order: "users", dir: "desc", empty: "Nothing passes these filters.", load: askRows<PortIn, PortInsAnswer>("/api/ports?to=chrome", (a) => { got = a; note.value = extensionsNote(a.set); }), loaded: (p, f) => count(got, p.matched, f) });
        });
        table.ready.catch((e) => { if ((e as Error).name !== "AbortError") host.replaceChildren(<p class="err">{(e as Error).message}</p>); });
        return <><p class="meta note">{() => note.value}</p><div class="fbar"><span class="meta">{() => shown.value}</span></div>{host}</>;
      }}
    </section>,
  );
}
