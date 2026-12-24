/** /mine/links?id=: the links of one extension on the list, one for each place it is posted in, and the clicks on them by day and by country (src/links.ts). */
import { LINKS } from "../../../src/config";
import { idIn } from "../../../src/items";
import { LINK_PLACES, markedStore, trackedLink, TRACKED, type LinkPlace } from "../../../src/linkplaces";
import type { LinksPage } from "../../../src/me";
import { action, Html, HttpError, setQuery, signal, type PageCtx } from "../../../lean";
import { CopyButton } from "../../components/copy";
import { usersChart } from "../../components/itemchart";
import { LoginForm } from "../../components/login";
import { Help, Icon, plural } from "../../components/ui";
import { me } from "../../lib/me";
import { app, bindTips, data, fmt, go, load, send, show, title } from "../../lib/site";
import { lang } from "../../shell/i18n";

const DAY = 864e5, FIRST = 10;
const names = new Intl.DisplayNames([lang === "zh" ? "zh-CN" : "en"], { type: "region" });
const country = (code: string) => { try { return names.of(code) ?? code; } catch { return code; } };
const sum = (list: { n: number }[]) => list.reduce((s, x) => s + x.n, 0);
export const PlaceName = ({ p }: { p: LinkPlace }) => <span translate={p.words ? undefined : "no"}>{p.name}</span>;

/** The clicks of `place`, or of all places with "", one bar a day. */
const Days = ({ p, place }: { p: LinksPage; place: string }) => {
  const by = new Map<string, number>();
  for (const x of p.byDay) if (!place || x.place === place) by.set(x.day, (by.get(x.day) ?? 0) + x.n);
  const days = Array.from({ length: p.days }, (_, i) => new Date(Date.parse(p.from) + i * DAY).toISOString().slice(0, 10)), max = Math.max(1, ...by.values());
  return (
    <figure class="admain" role="img" aria-label={`Clicks: ${days.flatMap((d) => (by.has(d) ? [`${d}: ${by.get(d)}`] : [])).join(", ") || 0}`}>
      <div class="adcols main" aria-hidden="true" ref={bindTips}>{days.map((d) => { const n = by.get(d) ?? 0; return <span tabindex={-1} data-v={`${fmt(n)} ${plural(n, "click")}`} data-l={d}>{n > 0 && <i style={`height:${((n / max) * 100).toFixed(1)}%`}></i>}</span>; })}</div>
      <figcaption><span>{p.from}</span><span>{p.to}</span></figcaption>
    </figure>
  );
};

const Countries = ({ p, place }: { p: LinksPage; place: string }) => {
  const by = new Map<string, number>();
  for (const x of p.countries) if (!place || x.place === place) by.set(x.country, (by.get(x.country) ?? 0) + x.n);
  const list = [...by].sort((a, b) => b[1] - a[1]), all = signal(false);
  return (
    <>{() => <>
      <table class="lkcountries"><thead><tr><th>country</th><th class="n">clicks</th></tr></thead>
        <tbody>{(all.value ? list : list.slice(0, FIRST)).map(([c, n]) => <tr><td>{!c ? <span>Not known</span> : c === "T1" ? <span>Tor network</span> : <span translate="no">{country(c)}</span>}</td><td class="n">{fmt(n)}</td></tr>)}</tbody></table>
      {list.length > FIRST && !all.value && <button type="button" class="linkbtn" onClick={() => { all.value = true; }}>{`Show all ${list.length}`}</button>}
    </>}</>
  );
};

/** Where the clicks are not ours to count: the store's own address, marked. */
const Direct = ({ id }: { id: string }) => (
  <section class="lkdirect">
    <h2>Links that go straight to the store</h2>
    <p class="meta">Links that redirect are turned down or disliked in these places. Post these there: we cannot count their clicks, but your own Chrome Web Store dashboard shows the page views of the three places with the most</p>
    <ul class="lklist">{LINK_PLACES.filter((x) => x.direct).map((x) => (
      <li><PlaceName p={x} /><code translate="no">{markedStore(id, x.id)}</code><CopyButton text={() => markedStore(id, x.id)} label="Copy link" said="Link copied" /></li>
    ))}</ul>
  </section>
);

export default async function linksPage(ctx: PageCtx) {
  title("Links and clicks");
  const { user, login } = me.peek(), id = idIn(ctx.query.get("id") ?? "");
  if (!user) return show(login === "off" ? <div class="rqcard"><h1>Links and clicks</h1><p>This is not open yet</p></div> : <div class="spologin"><LoginForm heading="Log in to make links for your extension" lede="See which place brings the clicks, on which day and from which country" /></div>);
  if (!id) return go("/mine");
  const days = signal(LINKS.ranges.find((d) => d === Number(ctx.query.get("days"))) ?? LINKS.ranges[1]), place = signal("");
  // clicks come in all the time: an answer kept from before is not used again
  const read = () => { const url = `/api/links?item=${id}&days=${days.peek()}`; data.clear(url); return load<LinksPage>(url); };
  let first: LinksPage;
  try { first = await read(); } catch (e) {
    if (!(e instanceof HttpError) || (e.status !== 404 && e.status !== 403)) throw e;
    return show(<div class="phead"><h1>Links and clicks</h1></div>, <p>{e.message}</p>, <p><a class="btn" href={`/mine?add=${id}`}>My extensions</a></p>);
  }
  const page = signal(first);
  const make = action(async () => { await send("/api/account/links-make", { item: id }); page.value = await read(); });
  const swap = action(async () => { const asked = days.peek(), got = await read(); if (asked === days.peek()) page.value = got; });
  const pick = (d: number) => { days.value = d; setQuery({ days: d === LINKS.ranges[1] ? "" : String(d) }); void swap.run(); };

  const Made = () => {
    const p = page.value, total = sum(p.byDay), missing = TRACKED.length - TRACKED.filter((t) => p.links.some((l) => l.place === t.id)).length;
    return (
      <>
        <div class="adtop"><h2>{`${fmt(total)} ${plural(total, "click")}`}</h2>
          <span class="adseg" role="group" aria-label="Range">{LINKS.ranges.map((d) => <button type="button" aria-pressed={() => String(days.value === d)} onClick={() => pick(d)}>{`${d} days`}</button>)}</span></div>
        {total > 0 && <section class="lkstats">
          <label class="lkpick"><span>Posted in</span> <select value={place.peek()} onChange={(e: Event) => { place.value = (e.target as HTMLSelectElement).value; }}>
            <option value="">All places</option>{TRACKED.map((t) => <option value={t.id} translate={t.words ? undefined : "no"}>{t.name}</option>)}</select></label>
          {() => <Days p={p} place={place.value} />}
          {p.users.length > 1 && <><h3>Users on the same days</h3>
            <Html html={usersChart(p.users, fmt, innerWidth < 600 ? 340 : 1000, 180, [p.from, p.to])} />
            <p class="meta">Users that rise after clicks came close in time. That does not show that the clicks brought them</p></>}
        </section>}
        <section>
          <h2>Links that count</h2>
          <ul class="lklist">{TRACKED.flatMap((t) => {
            const l = p.links.find((x) => x.place === t.id);
            if (!l) return [];
            const url = trackedLink(location.origin, l.code), n = sum(p.byDay.filter((x) => x.place === t.id));
            return [<li><PlaceName p={t} /><code translate="no">{url}</code><b class="mono">{`${fmt(n)} ${plural(n, "click")}`}</b><CopyButton text={() => url} label="Copy link" said="Link copied" /></li>];
          })}</ul>
          {missing > 0 && <button type="button" disabled={() => make.busy.value} onClick={() => void make.run()}>Add the missing places</button>}
        </section>
        {total > 0 && <section><h2>Countries</h2>{() => <Countries p={p} place={place.value} />}</section>}
      </>
    );
  };
  show(
    <div class="phead"><h1>Links and clicks <Help>
      <p>Each link leads to the extension's page in the Chrome Web Store and nowhere else. We count the click on the way.</p>
      <p>Programs and link previews are left out where they can be told, and the same browser on the same link counts once in ten minutes. Some programs pass as a browser, and your own clicks count too.</p>
      <p>Whether somebody then installed it only the store knows. The links carry a mark, so your own Chrome Web Store dashboard tells the page views by place as well, for the three with the most.</p>
      <p>Days begin at midnight UTC. A link goes on working when you take the extension off your list.</p></Help></h1>
      <a class="btn" href="/mine">My extensions</a></div>,
    <p class="lkwho"><Icon id={first.id} px={32} /><b translate="no">{first.name}</b></p>,
    <>{() => [make, swap].map((a) => a.error.value && <p class="ferr" role="alert">{a.error.value}</p>)}</>,
    <>{() => (page.value.links.length ? <Made /> : (
      <section><p class="minelede">Get one link for each place you post in, and see which of them brings the clicks</p>
        <button type="button" class="primary" disabled={() => make.busy.value} onClick={() => void make.run()}>Make the links</button></section>))}</>,
    <Direct id={first.id} />,
  );
  bindTips(app);
}
