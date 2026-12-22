/** The visitors' part of the usage page: how many came, and to which pages, from where and from which countries. */
import type { AdminVisits } from "../../src/me";
import { lang } from "../shell/i18n";
import { clock } from "../lib/when";
import { Cols } from "./cols";

const DASHBOARD = "https://dash.cloudflare.com/?to=/:account/web-analytics";
const n = (v: number) => Math.round(v).toLocaleString("en-US");
const names = new Intl.DisplayNames([lang === "zh" ? "zh-CN" : "en"], { type: "region" });
/** "JP" in words; what is no country's code stays as it came. */
const country = (code: string) => { try { return names.of(code) ?? code; } catch { return code; } };

const List = ({ title, unit, rows, name }: { title: string; unit: string; rows: AdminVisits["pages"]; name: (s: string) => string }) => (
  <div class="adlist"><table>
    <thead><tr><th>{title}</th><th class="n">{unit}</th></tr></thead>
    <tbody>{rows.map((r) => <tr>{r.name ? <td translate="no" title={r.name}>{name(r.name)}</td> : <td>Direct or unknown</td>}<td class="n">{n(r.n)}</td></tr>)}</tbody>
  </table></div>
);

export const Visits = ({ v }: { v: AdminVisits }) => (
  <section class="adsec advisits">
    <div class="adtop"><h2>Visitors</h2><a href={DASHBOARD} target="_blank" rel="nofollow noopener">See more in Cloudflare</a></div>
    {v.state === "off" ? <p class="meta">The key to read them, ANALYTICS_TOKEN, is not set</p> : v.state === "failed" ? <p class="meta">Cloudflare did not answer or refused the key</p> : (
      <>
        <p class="adbig"><span>Visits</span><b>{n(v.visits)}</b><span class="meta">{`${n(v.views)} ${v.views === 1 ? "page view" : "page views"}`}</span></p>
        <figure class="admain" role="img" aria-label={`Visits: ${v.points.join(", ")}`}><Cols main points={v.points} from={v.from} step={v.step} now={v.now} /><figcaption><span>{clock(v.from, v.now)}</span><span>Now</span></figcaption></figure>
        {v.views > 0 && <div class="adthree">
          <List title="Page" unit="Views" rows={v.pages} name={(s) => s} />
          <List title="Came from" unit="Visits" rows={v.sources} name={(s) => s} />
          <List title="Country" unit="Visits" rows={v.countries} name={country} />
        </div>}
        <p class="meta adrule">A visit begins when somebody comes from another site or opens the address directly</p>
      </>
    )}
  </section>
);
