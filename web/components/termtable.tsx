/**
 * The table of terms, shared by the Terms page and the home page: the term with its leading extension and tags,
 * the scan's call when asked for, status, early score, users trend, recent change, first entrant, entrants,
 * leader users and the leader's gain a day. A click on a column head sorts by it; long lists page.
 */
import { Html, type Signal } from "../../lean";
import type { TermIndex } from "../../src/types";
import { partsText, plain, tagLabel, type Status, type Term } from "../lib/model";
import { fmt } from "../lib/site";
import { pager } from "./pager";
import { spark } from "./termchart";
import { Facts, VERDICT_LABEL } from "./ui";

export const LANE_RULE: Record<Status, string> = {
  New: "First entrant at most 7 days ago",
  Heating: "Leader gaining 10+ users a day, nobody at 10k yet",
  Crowded: "10 or more entrants share the term",
  Taken: "An extension with 10,000+ users already has this term",
  "Suspected spam": "Many entrants with almost no users",
  Dormant: "No entrants, or nobody is growing",
};
export const cls = (s: Status) => "s-" + s.toLowerCase().replace(/\s+/g, "-");
/** Build now 2, Watch 1, anything else 0: the scan's marked terms sort above the rest. */
export const called = (t: { verdict: string }) => (t.verdict === "GO" ? 2 : t.verdict === "WATCH" ? 1 : 0);

export const TermLink = ({ t }: { t: Term }) => <a href={`/term?t=${encodeURIComponent(t.term)}`}>{t.term}</a>;
export const StatusChip = ({ s }: { s: Status }) => <span class={`chipst ${cls(s)}`} title={LANE_RULE[s]}><i></i>{s}</span>;
export const Meter = ({ v, wide = false }: { v: number; wide?: boolean }) => <span class={wide ? "meter wide dark" : "meter"}><i style={`width:${v}%`}></i></span>;
export const DuCell = ({ t }: { t: Term }) => <td class={{ "n mono": true, up: (t.du ?? 0) > 0 }}>{t.du ? (t.du > 0 ? "+" : "") + fmt(t.du) : "–"}</td>;
export const Spark = ({ t, idx, ds }: { t: Term; idx: TermIndex; ds: string[] }) => <span class="sparkn"><Html html={spark(idx[t.term], ds)} /><span class="mono">{fmt(t.users)}</span></span>;
/** The call, filled in only for a marked term so the eye finds those rows. */
const CallCell = ({ t }: { t: Term }) => <td class="nw">{called(t) ? <span class={`call ${t.verdict === "GO" ? "c-go" : "c-watch"}`}>{VERDICT_LABEL[t.verdict]}</span> : <span class="meta">–</span>}</td>;

export type TermSort = { key: keyof Term; dir: number };
export interface TermTableOpts {
  idx: TermIndex;
  /** the scan days, oldest first, for the users trend */
  ds: string[];
  /** read here, so a table drawn inside a reactive part is drawn again when it changes */
  sort: Signal<TermSort>;
  /** show the scan's call as a column */
  call?: boolean;
  /** one more column at the end, such as the day a term was last checked */
  extra?: [string, (t: Term) => string];
}

export function termTable(rows: Term[], o: TermTableOpts): HTMLElement {
  const cols: [keyof Term, string, boolean][] = [
    ["term", "term", false], ...(o.call ? [["verdict", "call", false] as [keyof Term, string, boolean]] : []),
    ["status", "status", false], ["score", "score", true], ["users", "users trend", true], ["du", "3-check change", true],
    ["age", "first entrant", true], ["entrants", "entrants", true], ["leaderUsers", "leader users", true], ["pace", "per day", true],
  ];
  const { key, dir } = o.sort.value;
  const val = (t: Term) => (key === "verdict" ? called(t) : t[key]!);
  const sorted = [...rows].sort((a, b) => { const A = val(a), B = val(b); return (A < B ? -1 : A > B ? 1 : 0) * dir || b.score - a.score; });
  const resort = (k: keyof Term) => (o.sort.value = { key: k, dir: key === k ? -dir : k === "term" || k === "status" ? 1 : -1 });
  const tbody = <tbody></tbody> as HTMLElement, bar = <div></div> as HTMLElement;
  const card = (
    <div class="card scroll">
      <table class="terms">
        <thead><tr>
          {cols.map(([k, n, numeric]) => <th class={{ sort: true, n: numeric }} aria-sort={key === k ? (dir > 0 ? "ascending" : "descending") : "none"} onClick={() => resort(k)}>{n}</th>)}
          {o.extra ? <th class="n">{o.extra[0]}</th> : null}
        </tr></thead>
        {tbody}
      </table>
      {bar}
      {sorted.length ? "" : <p class="meta">No term passes these filters.</p>}
    </div>
  ) as HTMLElement;
  pager(tbody, bar).set(sorted.map((t) => (
    <tr class={{ marked: !!o.call && called(t) > 0 }} title={`${plain(t).now} ${plain(t).window}`}>
      <td>
        <div class="tname"><TermLink t={t} />{t.moved ? <span class="moved">{t.moved}</span> : ""}</div>
        <div class="meta small">{t.leader}</div>
        {t.tags.length ? <div class="meta small"><Facts>{t.tags.map(tagLabel)}</Facts></div> : ""}
      </td>
      {o.call ? <CallCell t={t} /> : null}
      <td><StatusChip s={t.status} /></td>
      <td class="n" title={partsText(t)}><Meter v={t.score} /><b class="mono">{t.score}</b></td>
      <td class="n nw"><Spark t={t} idx={o.idx} ds={o.ds} /></td>
      <DuCell t={t} />
      <td class="n mono">{t.entrants ? t.age + " d" : "–"}</td><td class="n mono">{t.entrants}</td>
      <td class="n mono">{fmt(t.leaderUsers)}</td><td class="n mono up">{t.pace ? "+" + fmt(t.pace) : "–"}</td>
      {o.extra ? <td class="n mono nw">{o.extra[1](t)}</td> : null}
    </tr>
  )));
  return card;
}
