/** How the extensions that already carry a term did (src/fate.ts): the block of a brief, on /term and /check. */
import { FATE } from "../../src/config";
import { fateKnown, fateSays, percent, type Fate, type StoreFate } from "../../src/fate";
import { fmt } from "../lib/site";
import { Help } from "./ui";

const GROUPS = [`Under ${fmt(FATE.few)} users`, `${fmt(FATE.few)} to ${fmt(FATE.some - 1)} users`, `${fmt(FATE.some)} users or more`];
const share = (k: number, of: number) => `${k && percent(k, of) === 0 ? "<1" : percent(k, of)}%`;

/**
 * This term as one bar, the whole store's below it. Both count the same thing: the ones out for a year or more, or,
 * while there are too few of those to judge a term by, every one listed today.
 */
function Against({ f, store }: { f: Fate; store?: StoreFate | null }) {
  const old = fateKnown(f), listed = f.few + f.some + f.many, newer = listed - f.old;
  const groups = (s: StoreFate) => (old ? [s.oldFew, s.oldSome, s.old - s.oldFew - s.oldSome] : [s.few, s.some, s.many]);
  const row = (label: string, s: StoreFate, whole: boolean) => {
    const ks = groups(s), all = ks[0] + ks[1] + ks[2];
    return (
      <tr class={{ whole }}>
        <td>{label}</td>
        <td class="share"><div aria-hidden="true">{ks.map((k, i) => (k ? <i class={`g${i}`} style={`flex:${k}`}></i> : null))}</div></td>
        {ks.map((k, i) => <td><i class={`g${i}`}></i>{share(k, all)}</td>)}
      </tr>
    );
  };
  const left = f.gone ? `${fmt(f.gone)} that left the store` : "";
  return (
    <>
      <table class="fate">
        <thead><tr><th></th><th class="share"></th>{GROUPS.map((g, i) => <th><i class={`g${i}`}></i>{g}</th>)}</tr></thead>
        <tbody>
          {row("This term", f, false)}
          {store?.old ? row("Whole store", store, true) : null}
        </tbody>
      </table>
      <p class="meta">{old
        ? `Only extensions out for a year or more are counted here${newer ? `, not ${fmt(newer)} newer ${newer === 1 ? "one" : "ones"}` : ""}${left ? `${newer ? " and" : ", not"} ${left}` : ""}`
        : `All extensions in the store are counted here, new ones too${left ? `, but not ${left}` : ""}`}</p>
    </>
  );
}

/** Nothing when there is no count: a scan or an answer from before it was made. */
export function FateView({ f, store }: { f?: Fate | null; store?: StoreFate | null }) {
  if (!f) return null;
  return (
    <>
      <h2>
        How earlier ones did
        <Help>
          <p>Every extension with all words of the term in its name, by the users it has today. The store shows no count for the smallest ones, so those are under {fmt(FATE.few)}. An extension the scan has not read yet is left out.</p>
          <p>Extensions that left the store before {FATE.from} are not known, so the real record is probably worse than this.</p>
        </Help>
      </h2>
      <div class="card" id="fate">
        <p class="why">{fateSays(f, store)}</p>
        {f.few + f.some + f.many ? <Against f={f} store={store} /> : null}
      </div>
    </>
  );
}
