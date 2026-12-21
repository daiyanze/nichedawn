/** /wins: extensions built from terms found here, with their users over time. */
import type { TermIndex, Win } from "../../src/types";
import { fmt, load, q, show, title } from "../lib/site";
import { TERMS } from "../lib/files";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => ["/data/index/wins.json", TERMS];

const storePage = (id: string) => `https://chromewebstore.google.com/detail/x/${id}`;

/** /wins: extensions built from a term found here (config.BUILT), with their users since the scan started following them. */
export default async function winsPage() {
  const [wins, idx] = await Promise.all([
    load<Record<string, Win>>("/data/index/wins.json").catch(() => ({} as Record<string, Win>)),
    load<TermIndex>("/data/index/terms.json"),
  ]);
  title("Wins");
  const iso = (t: number | null) => (t ? new Date(t * 1000).toISOString().slice(0, 10) : "");
  const rows = Object.entries(wins).map(([id, w]) => {
    const ds = Object.keys(w.users).sort(), now = w.users[ds[ds.length - 1]] ?? 0, first = w.users[ds[0]] ?? 0;
    const found = Object.keys(idx[w.term] ?? {}).sort()[0] ?? "";
    const launched = iso(w.created);
    const lag = found && launched ? Math.round((Date.parse(launched) - Date.parse(found)) / 864e5) : null;
    const row = (
      <tr>
        <td><a href={storePage(id)}>{w.name}</a>{w.note ? <><br /><span class="meta">{w.note}</span></> : ""}</td>
        <td><a class="t" href={`/term?t=${q(w.term)}`}>{w.term}</a></td><td class="mono">{found}</td><td class="mono">{launched}</td><td class="n">{lag ?? ""}</td>
        <td class="n">{fmt(now)}</td><td class="n">{ds.length > 1 ? `${now >= first ? "+" : ""}${fmt(now - first)} in ${ds.length} days` : ""}</td>
      </tr>
    );
    return { now, row };
  }).sort((a, b) => b.now - a.now);
  show(
    <h1>Wins</h1>,
    rows.length ? (
      <div class="card scroll">
        <table>
          <thead><tr><th>extension</th><th>term</th><th>term first seen</th><th>launched</th><th class="n">days after the term</th><th class="n">users</th><th class="n">change</th></tr></thead>
          <tbody>{rows.map((r) => r.row)}</tbody>
        </table>
      </div>
    ) : (
      <div class="card">
        <p>Nothing here yet.</p>
        <p class="meta">Built an extension from a term on this site? Add its id and the term to <code>BUILT</code> in <code>src/config.ts</code>; it shows up after the next scan.</p>
      </div>
    ),
  );
}
