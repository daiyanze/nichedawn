/** /admin/usage: who comes to the site, which features people use, and how often. ?range= is the state of the page. */
import type { AdminUsage, AdminVisits, Feature, MonitorRange } from "../../../src/me";
import { action, setQuery, signal, type PageCtx } from "../../../lean";
import { Cols } from "../../components/cols";
import { RangePick, rangeFrom } from "../../components/range";
import { Visits } from "../../components/visits";
import { clock } from "../../lib/when";
import { load, q, show, title } from "../../lib/site";

const NAME: Record<Feature, string> = {
  check: "Instant checks", term: "Term pages", extension: "Extension pages", search: "Extension searches", lists: "Extension lists", publisher: "Publisher pages",
  ports: "Port gaps", signals: "Warning signs", following: "Following", feed: "Feed reads", download: "Files downloaded", mcp: "MCP calls",
};
const n = (v: number) => Math.round(v).toLocaleString("en-US");

const Body = ({ u }: { u: AdminUsage }) => {
  if (!u.ready) return <p class="adline"><b>The counts could not be read</b><span class="meta">Cloudflare did not answer, or nothing has been counted yet</span></p>;
  return (
    <>
      <ul class="adsmall aduse">{u.features.map((f) => (
        <li><span>{NAME[f.id]}</span><b>{n(f.n)}</b><Cols points={f.points} from={u.from} step={u.step} now={u.now} /></li>
      ))}</ul>
      <p class="meta aduses"><span>{clock(u.from, u.now)}</span><span>Now</span></p>
      {u.tools.length > 0 && <section class="adsec"><h2>MCP calls by tool</h2>
        <div class="adlist"><table>
          <thead><tr><th>Tool</th><th class="n">Times</th></tr></thead>
          <tbody>{u.tools.map((t) => <tr><td translate="no">{t.name}</td><td class="n">{n(t.n)}</td></tr>)}</tbody>
        </table></div>
      </section>}
    </>
  );
};

export default async function usagePage(ctx: PageCtx) {
  title("Usage");
  const range = signal<MonitorRange>(rangeFrom(ctx.query.get("range")));
  const read = (r: MonitorRange) => Promise.all([load<AdminVisits>(`/api/admin/visits?range=${q(r)}`), load<AdminUsage>(`/api/admin/usage?range=${q(r)}`)]);
  const both = signal(await read(range.peek()));
  const change = action(async (r: MonitorRange) => { const got = await read(r); if (range.peek() === r) both.value = got; });
  show(
    <div class="phead"><h1>Usage</h1><RangePick range={range} pick={(id) => { range.value = id; setQuery({ range: id === "24h" ? "" : id }); void change.run(id); }} /></div>,
    <>{() => change.error.value && <p class="ferr" role="alert">{change.error.value}</p>}</>,
    <>{() => <><Visits v={both.value[0]} /><h2 class="adfeat">Features used</h2><Body u={both.value[1]} /></>}</>,
    <p class="meta">A page opened again within an hour comes from the browser and is not counted among the features</p>,
  );
}
