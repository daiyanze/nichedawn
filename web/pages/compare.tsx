/** /compare?ids=a,b: two to five extensions side by side (src/compare.ts). With one, or none, it is the place to pick the others. */
import { compareIds, COMPARE_MAX, type Compared, type Comparison } from "../../src/compare";
import { categoryName } from "../lib/names";
import type { Change, ItemHit } from "../../src/items";
import { Html, onCleanup, rewrite, signal, type Child } from "../../lean";
import { ask, HitTable, t } from "../components/extension";
import { Iap, IAP_NOTE, iapWord } from "../components/iap";
import { usersChart } from "../components/itemchart";
import { ic } from "../components/icons";
import { Chip, Help, Icon, plural, Stars } from "../components/ui";
import { permRows, siteAccess } from "../lib/perms";
import { app, bindTips, fmt, q, show, title } from "../lib/site";
import { stopped } from "../lib/stopped";
import { compared, setTray, tray } from "../lib/tray";

const DAY = 864e5;
const Unknown = () => <span class="meta">Not known yet</span>;
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${fmt(Math.abs(n))}`;
/** "+1.2%", "+34%": what a gain is of the count before it. */
const share = ({ gain, from }: Change) => {
  const p = (100 * gain) / from.users, a = Math.abs(p);
  return `${p > 0 ? "+" : "−"}${a < 0.1 ? "<0.1" : a < 10 ? a.toFixed(1) : fmt(Math.round(a))}%`;
};
const Moved = ({ c }: { c: Change | null }) => (c
  ? <span title={`${c.from.day} to ${c.to.day}`}>{signed(c.gain)} {c.from.users > 0 && c.gain ? <span class="meta">{share(c)}</span> : ""}</span>
  : <span class="meta">Too few readings</span>);
const Day = ({ v }: { v: string | null }) => (v ? <><span class="mono nw">{v}</span> <span class="meta nw">{`${fmt(Math.max(0, Math.floor((Date.now() - t(v)) / DAY)))} d ago`}</span></> : null);

interface Row { label: Child; mono?: boolean; cell: (x: Compared) => Child }

/** The rows, in groups; `W` is how wide a chart may be. */
function groups(xs: Compared[], W: number): [string, Row[]][] {
  const days = xs.flatMap((x) => x.history.map((r) => r.day)).sort(), span: [string, string] = [days[0], days[days.length - 1]];
  const perms = permRows([...new Set(xs.flatMap((x) => x.details?.perms ?? []))]);
  const kept = (x: Compared, f: (d: NonNullable<Compared["details"]>) => Child) => (x.details ? f(x.details) : <Unknown />);
  return [
    ["Users and ratings", [
      { label: "Users", cell: (x) => (x.latest ? <><b class="cmpbig">{x.latest.users.toLocaleString("en-US")}</b> <span class="meta nw">{`on ${x.latest.day}`}</span></> : <span class="meta">No count shown</span>) },
      { label: "In a week", cell: (x) => <Moved c={x.week} /> },
      { label: "In a month", cell: (x) => <Moved c={x.month} /> },
      { label: <>Over time <small>Same dates, each on its own scale</small></>, cell: (x) => (x.history.length > 1 ? <Html html={usersChart(x.history, fmt, W, 130, span)} /> : <span class="meta">Too few readings</span>) },
      { label: "Rating", cell: (x) => (x.item.rating && x.item.ratings ? <><Stars v={x.item.rating} /> <span class="meta">({fmt(x.item.ratings)})</span></> : <span class="meta">No ratings</span>) },
      { label: "Ratings in a month", cell: (x) => <Moved c={x.rated} /> },
    ]],
    ["Listing", [
      { label: "In-app purchases", cell: (x) => <Iap v={iapWord(x.iap)} /> },
      { label: "Launched", cell: (x) => <Day v={x.item.created} /> },
      { label: "Last updated", cell: (x) => <Day v={x.item.updated} /> },
      { label: "Category", cell: (x) => categoryName(x.item.category) },
      { label: "Publisher", cell: (x) => (x.item.publisher ? <a href={`/dev?id=${q(x.item.publisher)}`} translate="no">{x.details?.pubName ?? x.item.publisher}</a> : null) },
      { label: "Version", cell: (x) => kept(x, (d) => <span class="mono" translate="no">{d.version ?? ""}</span>) },
      { label: "Languages", cell: (x) => kept(x, (d) => (d.langs ? fmt(d.langs) : "")) },
      { label: "Size", cell: (x) => kept(x, (d) => <span class="mono">{d.size ?? ""}</span>) },
    ]],
    ["What it may access", [
      { label: "Sites", cell: (x) => kept(x, (d) => { const s = siteAccess(d.hosts); return s.all ? <Chip cls="s-suspected-spam" label="Every site" /> : s.sites.length ? <span title={s.sites.slice(0, 20).join("  ")}>{`${fmt(s.sites.length)} ${plural(s.sites.length, "site")}`}</span> : "None"; }) },
      ...perms.map((p): Row => ({ label: <><span class="mono" translate="no">{p.name}</span>{p.text && <small>{p.text}</small>}</>, cell: (x) => kept(x, (d) => (d.perms.includes(p.name) ? p.wide ? <Chip cls="s-suspected-spam" label="Yes" /> : "Yes" : <span class="meta">No</span>)) })),
    ]],
  ];
}

const Side = ({ xs, drop }: { xs: Compared[]; drop: (id: string) => void }) => {
  // the first column is 160 wide on a wide screen; on a narrow one the labels lie over the cells, and a column is as wide as app.css says
  const wide = app.clientWidth > 860, col = wide ? (app.clientWidth - 170) / Math.max(2, xs.length) : Math.max(150, (innerWidth - 48) / xs.length);
  const W = Math.max(130, Math.min(360, Math.floor(col) - 16));
  return (
    <div class="cmp scroll" style={`--n:${xs.length}`}>
      <table>
        <thead><tr><td></td>{xs.map((x) => (
          <th scope="col"><span class="cmphead">
            <Icon id={x.id} px={28} /><a class="t" href={`/item?id=${x.id}`} translate="no" title={x.item.name}>{x.item.name}</a>
            <button type="button" aria-label={`Take out ${x.item.name}`} title="Take out" onClick={() => drop(x.id)}><Html html={ic("close")} /></button>
          </span>{x.gone && <Chip cls="s-suspected-spam" label="Left the store" />}</th>
        ))}</tr></thead>
        {groups(xs, W).map(([name, rows], i) => (
          <tbody>
            <tr class="cmpg"><th colspan={xs.length + 1} scope="rowgroup"><span>{name}</span></th></tr>
            {/* on a phone the names at the top are out of sight by now */}
            {i > 0 && <tr class="cmpn" aria-hidden="true"><td></td>{xs.map((x) => <td><span translate="no">{x.item.name}</span></td>)}</tr>}
            {rows.map((r) => <tr><th scope="row"><span>{r.label}</span></th>{xs.map((x) => <td>{r.cell(x)}</td>)}</tr>)}
          </tbody>
        ))}
      </table>
    </div>
  );
};

/** Finds extensions to tick. Looking one up by name is a search like any other. */
function Finder({ label }: { label: string }) {
  const found = signal<ItemHit[] | null>(null), wrong = signal(""), busy = signal(false);
  const submit = async (e: Event) => {
    e.preventDefault();
    const text = String(new FormData(e.target as HTMLFormElement).get("q")).trim();
    if (!text) return;
    busy.value = true;
    wrong.value = "";
    try { found.value = (await ask<{ items: ItemHit[] }>(`/api/items?q=${q(text)}`)).items; } catch (err) { wrong.value = (err as Error).message; }
    busy.value = false;
  };
  return (
    <div class="cmpfind">
      <form class="fbar" onSubmit={submit}>
        <label for="cmpq">{label}</label><input type="search" id="cmpq" name="q" maxlength="80" required placeholder="Name, id or store address" autocomplete="off" /><button type="submit" disabled={busy}>Search</button>
      </form>
      {() => wrong.value && <p class="ferr" role="alert">{wrong.value}</p>}
      <div aria-live="polite">{() => found.value && (found.value.length ? <HitTable hits={found.value} /> : <p class="meta">No extension the scan has read has these words in its name.</p>)}</div>
    </div>
  );
}

export default async function comparePage() {
  title("Compare extensions");
  const ids = compareIds(new URLSearchParams(location.search).get("ids") ?? "");
  const head = (
    <div class="phead"><h1>Compare extensions <Help><p>{`Two to ${COMPARE_MAX} extensions side by side. Tick them in any list, or press Compare on an extension's page. The address holds the choice, so it can be shared.`}</p><p><b>In-app purchases</b>: <span>{IAP_NOTE}</span></p><p>Numbers are as old as the last reading of each page. Not known yet means the scan has not read that part since it began to keep it.</p></Help></h1></div>
  );
  let got: Comparison = { items: [], missing: [], similar: [] };
  if (ids.length) {
    try { got = await ask<Comparison>(`/api/compare?ids=${ids.join(",")}`); } catch (e) { return show(head, <p class="err">{(e as Error).message}</p>); }
  }
  const shown = signal(got.items);
  const mark = () => {
    const xs = shown.peek();
    compared.value = xs.map((x) => x.id);
    setTray(xs.map((x) => ({ id: x.id, name: x.item.name })), xs.length < 2);
  };
  // what was ticked on the way here stays when the address names nothing
  if (ids.length) mark();
  onCleanup(() => {
    // looked at and left as it was: the bar does not follow to the next page
    const on = compared.peek();
    if (on.length > 1 && tray.peek().length === on.length && tray.peek().every((x) => on.includes(x.id))) setTray([]);
    compared.value = [];
  });
  const drop = (id: string) => {
    shown.value = shown.peek().filter((x) => x.id !== id);
    rewrite(location.pathname + (shown.peek().length ? `?ids=${shown.peek().map((x) => x.id).join(",")}` : ""));
    mark();
    bindTips(app);
  };
  const search = !stopped("search");
  show(
    head,
    got.missing.length > 0 && <p class="meta">{got.missing.length === 1 ? "The scan has not read one of these extensions." : `The scan has not read ${got.missing.length} of these extensions.`}</p>,
    () => (shown.value.length ? <Side xs={shown.value} drop={drop} /> : null),
    () => (shown.value.length < COMPARE_MAX && search ? <Finder label={shown.value.length ? "Add another" : "Find extensions to compare"} /> : null),
    got.similar.length > 0 && <><h2>Similar extensions</h2><p class="meta">Tick the ones to put beside it</p><HitTable hits={got.similar} /></>,
  );
  bindTips(app);
}
