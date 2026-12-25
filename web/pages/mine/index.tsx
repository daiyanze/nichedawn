/** /mine: the extensions somebody put on their own list, each beside those launched in the same days (src/mine.ts). ?add=<id> and ?term= fill in the form. */
import { planSays } from "../../../src/reread";
import { reread } from "../../lib/reread";
import { idIn } from "../../../src/items";
import type { AlikePage, MineFacts, MineItem, MinePage } from "../../../src/me";
import { action, handleSubmit, Html, signal, toast, type PageCtx } from "../../../lean";
import { Alike } from "../../components/alike";
import { ask } from "../../components/extension";
import { usersChart } from "../../components/itemchart";
import { LoginForm } from "../../components/login";
import { Help, Icon, plural } from "../../components/ui";
import { storePage } from "../../lib/links";
import { me } from "../../lib/me";
import { app, bindTips, fmt, q, send, show, title } from "../../lib/site";

const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${fmt(Math.abs(n))}`;
const Fact = ({ label, value, tip }: { label: string; value: string; tip?: string }) => <div title={tip}><dt>{label}</dt><dd>{value}</dd></div>;
/** Whole days since a day of the store. */
const age = (day: string) => Math.max(0, Math.floor((Date.now() - Date.parse(day)) / 864e5));

function Standing({ f }: { f: MineFacts }) {
  const c = f.cohort;
  if (f.gone) return <p class="minesays">{`Left the store on ${f.gone}`}</p>;
  if (!c) return null;
  if (c.median === null || c.top === null) return <p class="meta">{`Only ${fmt(c.n)} extensions launched in the same days show a user count, too few to compare with`}</p>;
  return (
    <>
      {c.below === null
        ? <p class="minesays">The store shows no user count for it yet</p>
        : <>
          <p class="minesays">{`More users than ${c.below}% of those launched in the same days`}</p>
          <div class="minebar" aria-hidden="true"><i style={`left:${c.below}%`}></i></div>
        </>}
      <dl class="winfacts">
        {f.week && <Fact label="In a week" value={signed(f.week.gain)} tip={`${f.week.from.day} to ${f.week.to.day}`} />}
        <Fact label="The middle one has" value={fmt(c.median)} />
        <Fact label="The top tenth starts at" value={fmt(c.top)} />
        {c.category && <Fact label="Ahead of in its category" value={`${c.category.below}%`} tip={`${fmt(c.category.n)} extensions`} />}
      </dl>
      <p class="meta">{`Compared with ${fmt(c.n)} extensions launched from ${c.from} to ${c.to} and still in the store`}{c.uncounted > 0 && <><br />{`${fmt(c.uncounted)} more show no user count and are left out`}</>}</p>
    </>
  );
}

const One = ({ x, alike, onDrop }: { x: MineItem; alike: () => AlikePage | null; onDrop: () => void }) => {
  const f = x.facts, now = f?.latest?.users ?? null;
  return (
    <article class="winone mineone">
      <div class="winwho">
        <Icon id={x.id} px={48} />
        <div>
          <h2 translate="no"><a href={f ? `/item?id=${x.id}` : storePage(x.id)}>{x.name}</a></h2>
          {f?.launched && <p>{`Launched ${f.launched}, ${age(f.launched)} ${plural(age(f.launched), "day")} ago`}</p>}
        </div>
      </div>
      <div class="winsays">
        {f ? <Standing f={f} /> : x.over
          ? <p class="meta">Past what a free account holds, so nothing is read for it</p>
          : <p class="meta">The scan has not read it yet. That takes about a day after the launch</p>}
        <p class="acts">
          <a class="btn" href={`/mine/check?id=${x.id}${x.term ? `&term=${q(x.term)}` : ""}`}>Check the listing</a>
          {x.win === "shown" ? <a href="/wins">On the Wins page</a> : x.win === "open" ? <a href="/wins">Sent in for the Wins page</a> : f && !f.gone && <a href={`/wins/new?id=${x.id}${x.term ? `&term=${q(x.term)}` : ""}`}>Show it on the Wins page</a>}
          {!f?.gone && <a href={`/launch?name=${q(x.name)}&link=${q(storePage(x.id))}${x.term ? `&term=${q(x.term)}` : ""}`}>Get it seen</a>}
          <button type="button" class="linkbtn" onClick={onDrop}>Take off the list</button>
        </p>
      </div>
      {f && <div class="winusers">
        <p>{now === null ? <span class="meta">No user count yet</span> : <><b class="mono">{fmt(now)}</b> <span>{plural(now, "user")}</span></>}</p>
        {f.history.length > 1 && <Html html={usersChart(f.history, fmt, 360, 130)} />}
      </div>}
      {f && !x.over && (() => { const a = alike(); return a?.on && a.day ? <Alike item={x.id} page={a} /> : null; })}
    </article>
  );
};

export default async function minePage(ctx: PageCtx) {
  title("My extensions");
  const { user, login, selling } = me.peek();
  if (!user) return show(login === "off" ? <div class="rqcard"><h1>My extensions</h1><p>This is not open yet</p></div> : <div class="spologin"><LoginForm heading="Log in to keep your extensions here" lede="See every day how they do beside others launched at the same time" /></div>);
  const read = () => ask<MinePage>("/api/mine");
  const page = signal(await read()), add = ctx.query.get("add") ?? "";
  // it takes a second look at all that is new, so the page does not wait for it, and stands without it
  const alike = signal<AlikePage | null>(null), look = () => void ask<AlikePage>("/api/mine/alike").then((a) => { alike.value = a; }, () => {});
  const put = action(async (v: Record<string, unknown>) => { await send("/api/account/mine-add", v); page.value = await read(); look(); }, { done: () => toast("Added") });
  const drop = action(async (id: string) => { await send("/api/account/mine-drop", { item: id }); page.value = await read(); }, { done: () => toast("Taken off the list") });
  const full = () => page.value.list.length >= page.value.most;

  const Add = () => (
    <form class="mineadd" ref={(f: HTMLFormElement) => handleSubmit(f, (v) => put.run(v), { item: (v) => !idIn(String(v ?? "")) && "Paste the address of its page in the Chrome Web Store" })}>
      <div><label for="mineitem">Store link or ID</label>
        <input id="mineitem" name="item" required value={idIn(add) ? storePage(add) : ""} placeholder="https://chromewebstore.google.com/detail/…" autocomplete="off" /></div>
      <div><label for="mineterm">Term it should be found by (optional)</label>
        <input id="mineterm" name="term" maxlength="60" value={ctx.query.get("term") ?? ""} autocomplete="off" /></div>
      <button type="submit" class="primary" disabled={() => put.busy.value}>Add it</button>
      {() => put.error.value && <p class="ferr" role="alert">{put.error.value}</p>}
    </form>
  );
  const Full = () => (
    <p class="meta">{`Your list holds ${page.value.most}`}{page.value.most < page.value.pro && selling && <><br /><span>{`With Pro it holds ${page.value.pro}`}</span> <a href="/pricing">See Pro</a></>}</p>
  );
  show(
    <div class="phead">
      <h1>My extensions <Help><p>Put your own extensions here and see every day how they do. The scan reads them daily.</p><p>Each is compared with the extensions launched up to three days before or after it that are still in the store, by the user counts the store shows. <span>{planSays(reread())}</span></p><p>Below it come new extensions of other publishers whose name and description are both close to it. That does not make them copies: look at them and mark those that are none.</p><p>Anybody can put any extension on their list, so being here does not say whose it is. Only you see your list.</p></Help></h1>
      <a class="btn" href="/mine/check">Check a draft</a>
    </div>,
    <>{() => (page.value.list.length
      ? <div class="winlist">{page.value.list.map((x) => <One x={x} alike={() => alike.value} onDrop={() => void drop.run(x.id)} />)}</div>
      : <p class="minelede">Add an extension you publish and see every day how its users compare with others launched at the same time</p>)}</>,
    <>{() => drop.error.value && <p class="ferr" role="alert">{drop.error.value}</p>}</>,
    <section class="minemore">{() => (full() ? <Full /> : <>{page.value.list.length > 0 && <h2>Add another</h2>}<Add /></>)}</section>,
  );
  bindTips(app);
  if (page.peek().list.length) look();
}
