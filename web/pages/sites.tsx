/**
 * /sites: extensions by the website they are made for (src/sites.ts). Without ?s=, every such website, or (?view=few) the ones many people use
 * and few extensions are made for. With it, one website: how its users are spread, what is new there, and its extensions. While part of
 * the store is unread, the page shows how much is, and never says that a website is open.
 */
import type { BoardRow, Coverage, SiteAnswer, SiteFacts, SiteItem, SitesAnswer, SiteView } from "../../src/sites";
import { setQuery, signal, untrack, type PageCtx } from "../../lean";
import { askRows, dataTable, type Col } from "../components/datatable";
import { ItemName, Mono } from "../components/extension";
import { ItemTabs } from "../components/itemtabs";
import { SiteBox } from "../components/sitebox";
import { Chip, Help, Icon, plural } from "../components/ui";
import { fmt, go, q, show, title } from "../lib/site";

const at = (site: string) => `/sites?s=${q(site)}`;
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${fmt(Math.abs(n))}`;
const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);
/** Never more than there is: 94.6% is not 95. */
const readPct = (c: Coverage) => Math.floor((c.read / c.store) * 100);
const VIEWS: [SiteView, string][] = [["used", "Most users"], ["few", "Few extensions"]];

const SITES: Col<BoardRow>[] = [
  { key: "site", label: "website", type: "text", cell: (r) => <><a class="t" href={at(r.site)} translate="no">{r.site}</a><span class="meta sitesub">{`${fmt(r.n)} ${plural(r.n, "extension")}`}</span></> },
  { key: "users", label: "users", type: "num", num: true, cell: (r) => fmt(r.users) },
  { key: "n", label: "extensions", type: "num", num: true, cell: (r) => fmt(r.n) },
  // these two sort but have no filter, so that the table fits a small window
  { key: "recent", label: "new in 90 days", num: true, cell: (r) => (r.recent ? fmt(r.recent) : "") },
  { key: "top", label: "biggest", type: "text", cell: (r) => (r.top ? <span class="sitetop"><Icon id={r.top} px={16} /><a href={`/item?id=${r.top}`} translate="no" title={r.topName}>{r.topName}</a></span> : "") },
  { key: "share", label: "its share", num: true, cell: (r) => <span class="siteshare"><span class="fewbar" aria-hidden="true"><i style={`width:${r.share}%`} /></span>{`${r.share}%`}</span> },
];
const ITEMS: Col<SiteItem>[] = [
  { key: "name", label: "extension", type: "text", cell: (x) => <ItemName x={x} /> },
  { key: "users", label: "users", type: "num", num: true, cell: (x) => fmt(x.users) },
  { key: "gain", label: "change", type: "num", num: true, cell: (x) => (x.gain === null ? "" : x.gain ? signed(x.gain) : "0") },
  { key: "created", label: "launched", type: "date", cell: (x) => <Mono v={x.created} /> },
  { key: "updated", label: "updated", type: "date", cell: (x) => <Mono v={x.updated} /> },
];

/** How much of the store is read, until enough is. */
const Read = ({ c }: { c: Coverage }) => (c.ready || !c.store ? null : (
  <div class="siteread" title={`${fmt(c.read)} of ${fmt(c.store)} extensions read`}>
    <span class="fewbar" role="img" aria-label={`${readPct(c)}% of the store read`}><i style={`width:${readPct(c)}%`} /></span>
    <span class="meta">{`${readPct(c)}% of the store read`}</span>
  </div>
));

/** Who has the users: the biggest, the next four, the others. */
function Share({ f }: { f: SiteFacts }) {
  const names = [null, `Next ${Math.min(4, f.n - 1)}`, `Other ${fmt(f.n - 5)}`], parts = f.share.map((v, i) => ({ v, i })).filter(({ v, i }) => v > 0 || i === 0);
  return (
    <div class="sitesplit">
      <div class="sitebar" aria-hidden="true">{parts.map(({ v, i }) => <i class={`p${i}`} style={`flex-grow:${f.users ? v / f.users : 1}`} />)}</div>
      <ul>{parts.map(({ v, i }) => (
        <li><i class={`p${i}`} aria-hidden="true" /><b>{`${pct(v, f.users)}%`}</b>
          {i ? <span>{names[i]}</span> : <span class="sitetop"><Icon id={f.top.id} px={16} /><a href={`/item?id=${f.top.id}`} translate="no">{f.top.name}</a></span>}</li>
      ))}</ul>
    </div>
  );
}

const Fact = ({ name, children }: { name: string; children?: unknown }) => <div><dt>{name}</dt><dd>{children as Node}</dd></div>;

const Facts = ({ f, asked, c }: { f: SiteFacts; asked: string; c: Coverage }) => (
  <section class="sitehead" aria-label={f.site}>
    <div class="phead">
      <h2><a href={`https://${f.site}`} translate="no">{f.site}</a></h2>
      {asked.includes(".") && asked !== f.site && <span class="meta">{`${asked} is counted here`}</span>}
    </div>
    {(f.parent || f.parts.length > 0) && <p class="siteparts">
      {f.parent && <a class="btn pill" href={at(f.parent)} translate="no">{f.parent}</a>}
      {f.parts.map(([s, n]) => <a class="btn pill" href={at(s)}><span translate="no">{s}</span><b>{fmt(n)}</b></a>)}
    </p>}
    <div class="sitefacts">
      <dl>
        <Fact name={c.ready ? "Extensions" : "Extensions so far"}>{fmt(f.n)}</Fact>
        <Fact name="Users">{fmt(f.users)}</Fact>
        <Fact name="New in 90 days">{fmt(f.recent)}</Fact>
        <Fact name="Growing">{f.again ? `${fmt(f.growing)} of ${fmt(f.again)}` : <span class="meta">Not known yet</span>}</Fact>
        <Fact name="Biggest last updated">{f.stale ? <Chip cls="s-heating" label={`${fmt(f.stale)} days ago`} /> : <Mono v={f.top.updated} />}</Fact>
      </dl>
      <Share f={f} />
    </div>
  </section>
);

const None = ({ a }: { a: SiteAnswer }) => (
  <div class="sitenone">
    <p>{a.coverage.ready ? `No extension asks for ${a.asked} by name` : `None of the extensions read so far asks for ${a.asked} by name`}</p>
    {a.near.length > 0 && <p class="siteparts"><span class="meta">Close to it</span>{a.near.map((x) => <a class="btn pill" href={at(x.site)}><span translate="no">{x.site}</span><b>{fmt(x.n)}</b></a>)}</p>}
  </div>
);

export default function sitesPage(ctx: PageCtx) {
  const asked = (ctx.query.get("s") ?? "").trim(), few = signal(ctx.query.get("view") === "few");
  title(asked ? `Extensions for ${asked}` : "Extensions by website");
  const cover = signal<Coverage | null>(null), answer = signal<SiteAnswer | null>(null), count = signal(""), set = signal<SitesAnswer["set"] | null>(null);
  const failed = (host: HTMLElement) => (e: unknown) => { if ((e as Error).name !== "AbortError") host.replaceChildren(<p class="err">{(e as Error).message}</p>); };
  const matched = (n: number, of: number, filtered: boolean, all: string) => { count.value = filtered ? `${fmt(n)} of ${fmt(of)} match` : all; };

  const site = () => {
    const host = <div class="homeview"></div> as HTMLElement;
    dataTable<SiteItem>(host, {
      cols: ITEMS, order: "users", dir: "desc", empty: "No extension passes these filters.",
      load: askRows<SiteItem, SiteAnswer>(`/api/sites?s=${q(asked)}`, (a) => { cover.value = a.coverage; if (!answer.peek()) answer.value = a; }),
      loaded: (p, f) => { if (answer.peek()?.facts) matched(p.matched, answer.peek()!.total, f, ""); else host.replaceChildren(); },
    }).ready.catch(failed(host));
    return <>{() => answer.value && (answer.value.facts ? <Facts f={answer.value.facts} asked={answer.value.asked} c={answer.value.coverage} /> : <None a={answer.value} />)}<p class="meta sitecount">{() => count.value}</p>{host}</>;
  };

  const board = () => {
    const shut = () => !cover.value?.ready;
    const open = (v: SiteView) => { if ((v === "few") === few.peek()) return; setQuery({ view: v === "few" ? "few" : null, page: null }); count.value = ""; few.value = v === "few"; };
    return (
      <section class="home">
        <div class="seg hometabs" role="tablist" aria-label="Websites">{VIEWS.map(([v, name]) => (
          <button type="button" role="tab" aria-pressed={() => String(few.value === (v === "few"))} aria-selected={() => String(few.value === (v === "few"))} disabled={() => v === "few" && shut()} onClick={() => open(v)}>
            {name}{() => v === "few" && cover.value && !cover.value.ready && <span class="meta"> {`opens at ${cover.value.at}% read`}</span>}
          </button>
        ))}</div>
        {() => {
          const v: SiteView = few.value ? "few" : "used", host = <div class="homeview"></div> as HTMLElement;
          let total = 0;
          untrack(() => dataTable<BoardRow>(host, {
            cols: SITES, order: "users", dir: "desc", empty: "No website passes these filters.",
            load: askRows<BoardRow, SitesAnswer>(`/api/sites?view=${v}`, (a) => { total = a.total; cover.value = a.coverage; set.value = a.set; if (a.view !== v) { setQuery({ view: null }); few.value = false; } }),
            loaded: (p, f) => {
              if (!total) host.replaceChildren(<p class="meta note">{cover.peek()?.day ? "Nothing meets these conditions at the moment." : "None yet: the websites are counted after the next daily read."}</p>);
              else matched(p.matched, total, f, `${fmt(total)} ${plural(total, "website")}`);
            },
          }).ready.catch(failed(host)));
          return <><div class="fbar sitecount"><span class="meta">{() => count.value}</span>{v === "few" && <span class="meta">{() => set.value && `${fmt(set.value.users)} users or more, ${fmt(set.value.most)} extensions or fewer`}</span>}</div>{host}</>;
        }}
      </section>
    );
  };

  show(
    <h1>Extensions<Help>
      <p>An extension is made for a website when its manifest asks for that website or runs on it. One that asks for every website, or for more than a few, is counted for none.</p>
      <p>Users: the users of a website's extensions added up. Somebody with two of them counts twice.</p>
      <p>Change and Growing go by the user counts of the last 30 days, or since the first one the scan has.</p>
      <p>Few extensions leaves out a website whose biggest extension is its own.</p>
    </Help></h1>,
    <div class="frow"><ItemTabs on="sites" /></div>,
    <div class="siteform"><SiteBox value={asked} onPick={(s) => go(at(s))} />{() => cover.value && <Read c={cover.value} />}</div>,
    asked && <p class="siteback"><a href="/sites">All websites</a></p>,
    asked ? site() : board(),
  );
}
