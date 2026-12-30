/**
 * The table of terms, shared by the Terms page and the home page: the term with its leading extension and tags,
 * the scan's call when asked for, status, early score, users trend, recent change, first entrant, entrants,
 * leader users and the leader's gain a day. It shows the page of rows it is given: sorting by a column and turning the page ask the
 * Worker for another (paged.ts). On a phone a term takes two lines and its head the same two (app.css, by data-c): what does not
 * fit there is on the term's page.
 */
import { Html, type Signal } from "../../lean";
import { called, partsText, plain, tagLabel, type Status, type Term, type TermSort } from "../lib/model";
import { fmt } from "../lib/site";
import type { Paged } from "./paged";
import { drawBar } from "./pager";
import { sparkOf } from "./termchart";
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

export const TermLink = ({ t }: { t: Term }) => <a href={`/term?t=${encodeURIComponent(t.term)}`}>{t.term}</a>;
export const StatusChip = ({ s }: { s: Status }) => <span class={`chipst ${cls(s)}`} title={LANE_RULE[s]}><i></i>{s}</span>;
export const Meter = ({ v, wide = false }: { v: number; wide?: boolean }) => <span class={wide ? "meter wide dark" : "meter"}><i style={`width:${v}%`}></i></span>;
export const DuCell = ({ t }: { t: Term }) => <td data-c="du" class={{ "n mono": true, up: (t.du ?? 0) > 0 }}>{t.du ? (t.du > 0 ? "+" : "") + fmt(t.du) : "–"}</td>;
export const Spark = ({ t }: { t: Term }) => <span class="sparkn"><Html html={sparkOf(t.trend ?? [])} /><span class="mono">{fmt(t.users)}</span></span>;
/** The score with how it moved, always on the scale of 0 to 100. */
export const ScoreSpark = ({ scores = [], score }: { scores?: number[]; score: number }) => (
  <span class="sparkn scoren">
    {scores.length > 1 ? <span role="img" aria-label={`Score from ${scores[0]} to ${score} over ${scores.length} scans`}><Html html={sparkOf(scores, 56, 22, [0, 100])} /></span> : <Html html={sparkOf(scores, 56, 22, [0, 100])} />}
    <b class="mono">{score}</b>
  </span>
);
/** The call, filled in only for a marked term so the eye finds those rows. */
const CallCell = ({ t }: { t: Term }) => <td data-c="verdict" class="nw">{called(t) ? <span class={`call ${t.verdict === "GO" ? "c-go" : "c-watch"}`}>{VERDICT_LABEL[t.verdict]}</span> : <span class="meta">–</span>}</td>;

export interface TermTableOpts<T extends Term> {
  /** which page of how many rows this is, and what turns it */
  total: number;
  page: number;
  by: Pick<Paged<unknown>, "turn">;
  sort: Signal<TermSort>;
  /** show the scan's call as a column */
  call?: boolean;
  /** one more column at the end, such as the day a term was last checked */
  extra?: [string, (t: T) => string];
}

export function termTable<T extends Term>(rows: T[], o: TermTableOpts<T>): HTMLElement {
  const cols: [keyof Term, string, boolean][] = [
    ["term", "term", false], ...(o.call ? [["verdict", "call", false] as [keyof Term, string, boolean]] : []),
    ["status", "status", false], ["score", "score", true], ["users", "users trend", true], ["du", "3-check change", true],
    ["age", "first entrant", true], ["entrants", "entrants", true], ["leaderUsers", "leader users", true], ["pace", "per day", true],
  ];
  // as the rows came: the head changes with them, when the page in the new order is here
  const { key, dir } = o.sort.peek();
  const resort = (k: keyof Term) => (o.sort.value = { key: k, dir: key === k ? -dir : k === "term" || k === "status" ? 1 : -1 });
  const bar = <div></div> as HTMLElement;
  drawBar(bar, o.total, o.page, o.by.turn);
  return (
    <div class="card scroll">
      <table class={{ terms: true, dated: !!o.extra }}>
        <thead><tr>
          {cols.map(([k, n, numeric]) => <th data-c={k} class={{ sort: true, n: numeric }} aria-sort={key === k ? (dir > 0 ? "ascending" : "descending") : "none"} onClick={() => resort(k)}>{n}</th>)}
          {o.extra ? <th data-c="extra" class="n">{o.extra[0]}</th> : null}
        </tr></thead>
        <tbody>{rows.map((t) => (
          <tr class={{ marked: !!o.call && called(t) > 0 }} title={`${plain(t).now} ${plain(t).window}`}>
            <td data-c="term">
              <div class="tname"><TermLink t={t} />{t.moved ? <span class="moved">{t.moved}</span> : ""}</div>
              <div class="meta small">{t.leader}</div>
              {t.tags.length ? <div class="meta small"><Facts>{t.tags.map(tagLabel)}</Facts></div> : ""}
            </td>
            {o.call ? <CallCell t={t} /> : null}
            <td data-c="status"><StatusChip s={t.status} /></td>
            <td data-c="score" class="n nw" title={partsText(t)}><ScoreSpark scores={t.scores} score={t.score} /></td>
            <td data-c="users" class="n nw"><Spark t={t} /></td>
            <DuCell t={t} />
            <td data-c="age" class="n mono">{t.entrants ? t.age + " d" : "–"}</td><td data-c="entrants" class="n mono">{t.entrants}</td>
            <td data-c="leaderUsers" class="n mono">{fmt(t.leaderUsers)}</td><td data-c="pace" class="n mono up">{t.pace ? "+" + fmt(t.pace) : "–"}</td>
            {o.extra ? <td data-c="extra" class="n mono nw">{o.extra[1](t)}</td> : null}
          </tr>
        ))}</tbody>
      </table>
      {bar}
      {rows.length ? "" : <p class="meta">No term passes these filters.</p>}
    </div>
  ) as HTMLElement;
}
