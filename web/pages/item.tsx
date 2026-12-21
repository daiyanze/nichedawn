/** /item?id=: one extension, with the user counts kept for it. Read from the Worker (src/items.ts). */
import { REFRESH } from "../../src/config";
import { everyDays } from "../../src/refresh";
import type { Change, ItemPage } from "../../src/items";
import { usersChart } from "../components/itemchart";
import { Html } from "../../lean";
import { Chip, Facts, Help, Icon } from "../components/ui";
import { app, bindTips, fmt, q, show, title } from "../lib/site";
import { HitTable, ask, t } from "../components/extension";

/** One extension is read from the database first: its shape stands in when that is slow. */
export const loading = () => <div class="skel" role="status" aria-label="Loading…"><i></i><i></i><i></i><i></i><i></i></div>;

const storePage = (id: string) => `https://chromewebstore.google.com/detail/x/${id}`;

const DAY = 864e5;

const daysSince = (day: string, now: number) => Math.max(0, Math.floor((now - t(day)) / DAY));

const signed = (n: number, fmt: (n: number) => string) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${fmt(Math.abs(n))}`;

/** /item?id=: one extension. */
export default async function itemPage() {
  const id = new URLSearchParams(location.search).get("id") ?? "";
  title("Extension");
  let p: ItemPage;
  try {
    p = await ask<ItemPage>(`/api/item?id=${q(id)}`);
  } catch (e) {
    return show(
      <h1>Extension</h1>,
      <p class="err">{(e as Error).message}</p>,
      <p class="meta"><Facts>{[<a href="/items">Search extensions</a>, /^[a-p]{32}$/.test(id) && <a href={storePage(id)}>Store page</a>]}</Facts></p>,
    );
  }
  const x = p.item, now = Date.now(), h = p.history;
  title(x.name);
  const every = everyDays(x.created ? daysSince(x.created, now) : undefined);
  const often = every === 1 ? "every day" : `about every ${every} days`;
  const [young, mid] = REFRESH.tiers;
  const Tile = ({ v, l }: { v: string; l: string }) => <div class="tile"><div class="v">{v}</div><div class="l">{l}</div></div>;
  const Delta = ({ ch, label }: { ch: Change | null; label: string }) => (ch ? <Tile v={signed(ch.gain, fmt)} l={`${label} (${ch.from.day} to ${ch.to.day})`} /> : null);
  const users = h.length < 2 ? (
    <div class="card">
      <p class="meta">
        {h.length ? `One reading so far: ${fmt(h[0].users)} users on ${h[0].day}.` : "The store shows no user count for this extension yet."} The scan reads this extension {often} and keeps a count when it changed.
      </p>
    </div>
  ) : (
    <div class="card">
      <Html html={usersChart(h, fmt, Math.max(320, Math.min(1160, app.clientWidth - 32)))} />
      <details>
        <summary>Readings</summary>
        <table>
          <tbody>
            <tr><th>day</th><th class="n">users</th><th class="n">change</th></tr>
            {[...h].reverse().map((r, i, a) => (
              <tr><td class="mono">{r.day}</td><td class="n">{r.users.toLocaleString("en-US")}</td><td class="n">{a[i + 1] ? signed(r.users - a[i + 1].users, fmt) : ""}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
  show(
    <div class="phead">
      <div>
        <h1>
          <Icon id={x.id} px={32} /><span translate="no">{x.name}</span> {p.gone ? <Chip cls="s-suspected-spam" label="Left the store" /> : ""}
          <Help>Read off the extension's store page on {x.read}. The scan reads an extension launched in the last {young[0]} days every day, one launched in the last {mid[0]} days about every {mid[1]} days and any other about every {REFRESH.cycleDays} days, and keeps a user count only when it changed, so the line below has a point per change it saw, not per day.</Help>
        </h1>
      </div>
      <div class="right">
        {p.gone ? "" : <a class="btn" href={storePage(x.id)}>Store page</a>}
        {x.site ? <a class="btn" href={`https://${x.site}`} translate="no">{x.site}</a> : ""}
        <a class="btn" href={`/items?q=${q(x.name.split(/\s+/).slice(0, 2).join(" "))}`}>Similar names</a>
      </div>
    </div>,
    <p class="sub"><Facts>{[x.summary && <span translate="no">{x.summary}</span>, x.category && <span translate="no">{x.category}</span>]}</Facts></p>,
    <div class="tiles">
      <Tile v={p.latest ? p.latest.users.toLocaleString("en-US") : "–"} l={p.latest ? `users on ${p.latest.day}` : "no user count shown"} />
      <Delta ch={p.week} label="in a week" />
      <Delta ch={p.month} label="in a month" />
      <Tile v={x.rating && x.ratings ? x.rating.toFixed(1) : "–"} l={x.ratings ? `rating from ${fmt(x.ratings)}` : "no ratings"} />
      {x.created ? <Tile v={`${fmt(daysSince(x.created, now))} d`} l={`since launch on ${x.created}`} /> : null}
      {x.updated ? <Tile v={`${fmt(daysSince(x.updated, now))} d`} l={`since the last update on ${x.updated}`} /> : null}
    </div>,
    p.gone && <p class="meta">Missing from the store's list since {p.gone}.</p>,
    <h2>Users</h2>,
    users,
    p.siblings.length > 0 && <><h2>Same publisher</h2><HitTable hits={p.siblings} /></>,
    <p class="meta mono" translate="no">{x.id}</p>,
  );
  bindTips(app);
}
