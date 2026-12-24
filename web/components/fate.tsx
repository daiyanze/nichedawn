/** How the extensions that already carry a term did (src/fate.ts): the block of a brief, on /term and /check. */
import { FATE } from "../../src/config";
import { fateSays, percent, triedOf, type Fate, type StoreFate } from "../../src/fate";
import { fmt } from "../lib/site";
import { Help } from "./ui";

/** Nothing when there is no count: a scan or an answer from before it was made. */
export function FateView({ f, store }: { f?: Fate | null; store?: StoreFate | null }) {
  if (!f) return null;
  const all = triedOf(f), top = Math.max(1, f.few, f.some, f.many, f.gone);
  const rows: [string, number][] = [[`Under ${fmt(FATE.few)} users`, f.few], [`${fmt(FATE.few)} to ${fmt(FATE.some - 1)} users`, f.some], [`${fmt(FATE.some)} users or more`, f.many], ["Left the store", f.gone]];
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
        <p class="why">{fateSays(f, store).join(" ")}</p>
        {all ? (
          <table class="rbars fate">
            <tbody>
              {rows.map(([label, k]) => (
                <tr><td>{label}</td><td class="rbar">{k ? <i style={`width:${(100 * k) / top}%`}></i> : null}</td><td class="n mono">{fmt(k)}</td>{all >= FATE.enough ? <td class="n meta">{k && percent(k, all) === 0 ? "<1" : percent(k, all)}%</td> : null}</tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </div>
    </>
  );
}
