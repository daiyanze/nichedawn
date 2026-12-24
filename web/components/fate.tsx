/** How the extensions that already carry a term did (src/fate.ts): the block of a brief, on /term and /check. */
import { FATE } from "../../src/config";
import { fateKnown, fateSays, percent, triedOf, type Fate, type StoreFate } from "../../src/fate";
import { fmt } from "../lib/site";
import { Help } from "./ui";

const GROUPS = [`Under ${fmt(FATE.few)} users`, `${fmt(FATE.few)} to ${fmt(FATE.some - 1)} users`, `${fmt(FATE.some)} users or more`];
const olds = (s: StoreFate) => [s.oldFew, s.oldSome, s.old - s.oldFew - s.oldSome];
const share = (k: number, of: number) => `${k && percent(k, of) === 0 ? "<1" : percent(k, of)}%`;

/** The ones out for a year or more as one bar, with the whole store's below it. Both count the same thing. */
function Against({ f, store }: { f: Fate; store?: StoreFate | null }) {
  const newer = triedOf(f) - f.gone - f.old;
  const row = (label: string, s: StoreFate, whole: boolean) => (
    <tr class={{ whole }}>
      <td>{label}</td>
      <td class="share"><div aria-hidden="true">{olds(s).map((k, i) => (k ? <i class={`g${i}`} style={`flex:${k}`}></i> : null))}</div></td>
      {olds(s).map((k) => <td>{share(k, s.old)}</td>)}
    </tr>
  );
  return (
    <>
      <table class="fate">
        <thead><tr><th></th><th class="share"></th>{GROUPS.map((g, i) => <th><i class={`g${i}`}></i>{g}</th>)}</tr></thead>
        <tbody>
          {row("This term", f, false)}
          {store?.old ? row("Whole store", store, true) : null}
        </tbody>
      </table>
      <p class="meta">{`Only extensions out for a year or more are counted here${newer ? `, not ${fmt(newer)} newer ${newer === 1 ? "one" : "ones"}` : ""}${f.gone ? `${newer ? " and" : ", not"} ${fmt(f.gone)} that left the store` : ""}`}</p>
    </>
  );
}

/** Too few or too young to say how they did: a dot for each extension, or for up to 10, 100 of them when there are many. */
function Dots({ f }: { f: Fate }) {
  const counts = [f.few, f.some, f.many], all = f.few + f.some + f.many, old = olds(f);
  let per = 1;
  while (all / per > 150) per *= 10;
  return (
    <>
      <div class="fdots">
        {counts.map((k, i) => (k ? (
          <div>
            <span>{GROUPS[i]}</span><b>{fmt(k)}</b>
            <span class={`ds g${i}`} aria-hidden="true">{Array.from({ length: Math.ceil(k / per) }, (_, j) => <i class={{ on: per === 1 && j < old[i] }}></i>)}</span>
          </div>
        ) : null))}
        {f.gone ? <div><span>Left the store</span><b>{fmt(f.gone)}</b><span></span></div> : null}
      </div>
      {per > 1 ? <p class="meta">{`Each dot is up to ${fmt(per)} extensions`}</p> : f.old ? <p class="meta fkey"><span><i class="on"></i>Out for a year or more</span><span><i></i>Newer</span></p> : null}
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
        {fateKnown(f) ? <Against f={f} store={store} /> : triedOf(f) ? <Dots f={f} /> : null}
      </div>
    </>
  );
}
