/** /item?id=: one extension, with the user counts kept for it. Read from the Worker (src/items.ts). */
import { REFRESH } from "../../src/config";
import { everyDays } from "../../src/refresh";
import type { Change, ItemPage } from "../../src/items";
import { usersChart } from "../components/itemchart";
import { chip, facts, help, icon } from "../components/ui";
import { app, bindTips, esc, fmt, q, title } from "../lib/site";
import { HIT_HEAD, ask, hitRows, t } from "../components/extension";

/** One extension is read from the database first: its shape stands in when that is slow. */
export const loading = () => `<div class="skel" role="status" aria-label="Loading…"><i></i><i></i><i></i><i></i><i></i></div>`;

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
    return void (app.innerHTML = `<h1>Extension</h1><p class="err">${esc((e as Error).message)}</p>
<p class="meta">${facts([`<a href="/items">Search extensions</a>`, /^[a-p]{32}$/.test(id) && `<a href="${storePage(id)}">Store page</a>`])}</p>`);
  }
  const x = p.item, now = Date.now(), h = p.history;
  title(x.name);
  const every = everyDays(x.created ? daysSince(x.created, now) : undefined);
  const often = every === 1 ? "every day" : `about every ${every} days`;
  const [young, mid] = REFRESH.tiers;
  const tile = (v: string, l: string) => `<div class="tile"><div class="v">${v}</div><div class="l">${l}</div></div>`;
  const delta = (ch: Change | null, label: string) => (ch ? tile(signed(ch.gain, fmt), `${label} (${ch.from.day} to ${ch.to.day})`) : "");
  const users = h.length < 2
    ? `<div class="card"><p class="meta">${h.length ? `One reading so far: ${fmt(h[0].users)} users on ${h[0].day}.` : "The store shows no user count for this extension yet."} The scan reads this extension ${often} and keeps a count when it changed.</p></div>`
    : `<div class="card">${usersChart(h, fmt, Math.max(320, Math.min(1160, app.clientWidth - 32)))}
<details><summary>Readings</summary><table><tr><th>day</th><th class="n">users</th><th class="n">change</th></tr>${[...h].reverse().map((r, i, a) => `<tr><td class="mono">${r.day}</td><td class="n">${r.users.toLocaleString("en-US")}</td><td class="n">${a[i + 1] ? signed(r.users - a[i + 1].users, fmt) : ""}</td></tr>`).join("")}</table></details></div>`;
  app.innerHTML = `<div class="phead"><div><h1>${icon(x.id, 32)}<span translate="no">${esc(x.name)}</span> ${p.gone ? chip("s-suspected-spam", "Left the store") : ""}${help(`Read off the extension's store page on ${x.read}. The scan reads an extension launched in the last ${young[0]} days every day, one launched in the last ${mid[0]} days about every ${mid[1]} days and any other about every ${REFRESH.cycleDays} days, and keeps a user count only when it changed, so the line below has a point per change it saw, not per day.`)}</h1></div>
<div class="right">${p.gone ? "" : `<a class="btn" href="${storePage(x.id)}">Store page</a>`}${x.site ? `<a class="btn" href="https://${esc(x.site)}" translate="no">${esc(x.site)}</a>` : ""}<a class="btn" href="/items?q=${q(x.name.split(/\s+/).slice(0, 2).join(" "))}">Similar names</a></div></div>
<p class="sub">${facts([x.summary && `<span translate="no">${esc(x.summary)}</span>`, x.category && `<span translate="no">${esc(x.category)}</span>`])}</p>
<div class="tiles">${tile(p.latest ? p.latest.users.toLocaleString("en-US") : "–", p.latest ? `users on ${p.latest.day}` : "no user count shown")}${delta(p.week, "in a week")}${delta(p.month, "in a month")}
${tile(x.rating && x.ratings ? x.rating.toFixed(1) : "–", x.ratings ? `rating from ${fmt(x.ratings)}` : "no ratings")}
${x.created ? tile(`${fmt(daysSince(x.created, now))} d`, `since launch on ${x.created}`) : ""}
${x.updated ? tile(`${fmt(daysSince(x.updated, now))} d`, `since the last update on ${x.updated}`) : ""}</div>
${p.gone ? `<p class="meta">Missing from the store's list since ${p.gone}.</p>` : ""}
<h2>Users</h2>${users}
${p.siblings.length ? `<h2>Same publisher</h2><div class="card scroll"><table>${HIT_HEAD}<tbody>${hitRows(p.siblings)}</tbody></table></div>` : ""}
<p class="meta mono" translate="no">${x.id}</p>`;
  bindTips(app);
}
