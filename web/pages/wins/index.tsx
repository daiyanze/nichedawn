/** /wins: extensions people built from a term they found here, as they sent them in (src/wins.ts). Open to everybody. */
import type { MyWins, OwnExtension, WinShown, WinsPage } from "../../../src/me";
import { action, Html, signal } from "../../../lean";
import { usersChart } from "../../components/itemchart";
import { Chip, Help, Icon, plural, VerdictChip } from "../../components/ui";
import { storePage } from "../../lib/links";
import { me } from "../../lib/me";
import { ago } from "../../lib/when";
import { app, bindTips, data, fmt, load, q, send, show, title } from "../../lib/site";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => ["/api/wins"];

const MINE = "/api/account/wins";
const host = (url: string) => new URL(url).host.replace(/^www\./, "");
const STATE = { open: ["s-heating", "We are looking at it"], shown: ["v-go", "On this page"], declined: ["s-dormant", "Not shown"] } as const;

const Fact = ({ label, day, more }: { label: string; day: string; more?: unknown }) => <div><dt>{label}</dt><dd><span class="mono nw">{day}</span>{more as never}</dd></div>;

const Win = ({ w }: { w: WinShown }) => {
  const late = w.launched ? Math.round((Date.parse(w.launched) - Date.parse(w.found)) / 864e5) : null;
  const seen = <Fact label="Term first checked here" day={w.found} />;
  const up = w.launched && <Fact label="Launched" day={w.launched} more={late !== null && late > 0 ? <span class="meta">{`${late} ${plural(late, "day")} later`}</span> : null} />;
  const now = w.latest?.users ?? null;
  return (
    <article class="winone">
      <div class="winwho">
        <Icon id={w.id} px={48} />
        <div>
          <h2 translate="no">{w.gone ? w.name : <a href={storePage(w.id)}>{w.name}</a>}</h2>
          {(w.by || w.site) && <p class="facts">{w.by && <span translate="no">{w.by}</span>}{w.site && <a href={w.site} translate="no">{host(w.site)}</a>}</p>}
        </div>
      </div>
      <div class="winsays">
        {w.words && <p class="winwords" translate="no">{w.words}</p>}
        <p><span class="meta">Built for the term</span> <a class="t" href={`/term?t=${q(w.term)}`} translate="no">{w.term}</a></p>
        <dl class="winfacts">
          {late !== null && late < 0 ? [up, seen] : [seen, w.said && <Fact label="Our call before the launch" day={w.said.day} more={<VerdictChip v={w.said.call} />} />, up]}
        </dl>
      </div>
      <div class="winusers">
        <p>{now === null ? <span class="meta">No user count yet</span> : <><b class="mono">{fmt(now)}</b> <span>{plural(now, "user")}</span></>}</p>
        {w.history.length > 1 && <Html html={usersChart(w.history, fmt, 360, 130)} />}
        {w.gone && <p class="meta">{`Left the store on ${w.gone}`}</p>}
      </div>
    </article>
  );
};

const Own = ({ x }: { x: OwnExtension }) => (
  <section class="winown">
    <h2>Our own extension</h2>
    <div class="winwho">
      <Icon id={x.id} px={48} />
      <div>
        <h3 translate="no"><a href={storePage(x.id)}>{x.name}</a></h3>
        <p>Shows what Nichedawn knows about a term while you search the Chrome Web Store</p>
      </div>
      {x.users !== null && <p class="winownn"><b class="mono">{fmt(x.users)}</b> <span>{plural(x.users, "user")}</span></p>}
    </div>
    <p class="meta">We made it to go with this site, not from a term, so it is not one of the wins</p>
  </section>
);

const Send = () => <a class="btn primary" href="/wins/new">Send yours in</a>;

const Empty = ({ open }: { open: boolean }) => (
  <div class="winnone">
    <h1>Built an extension from a term here?</h1>
    <p>Send it in, and it is shown on this page to everybody who looks for what to build. Nobody has yet, so yours would be the first</p>
    <h2>What your entry shows</h2>
    <ul>
      <li>Your extension, with a link to its store page and one to your own site</li>
      <li>When the scan first checked the term, and its call before you launched</li>
      <li>Your users since the launch, as the store counts them</li>
    </ul>
    {open && <p class="acts"><Send /></p>}
    <p class="meta">We look at each one before it is shown. You can take yours down at any time</p>
  </div>
);

export default async function winsPage() {
  title("Wins");
  const [first, own] = await Promise.all([load<WinsPage>("/api/wins"), me.peek().user ? load<MyWins>(MINE).catch(() => ({ list: [] })) : { list: [] }]);
  const mine = signal<MyWins>(own), page = signal(first);
  const Mine = () => {
    const drop = action((id: string) => send<MyWins>("/api/account/win-withdraw", { id }, { clears: [MINE, "/api/wins"] }), { done: async (r) => { data.clear(); mine.value = r; page.value = await load<WinsPage>("/api/wins").catch(() => page.peek()); } });
    const sure = signal<string | null>(null);
    return (
      <section class="winmine">
        <h2>What you sent in</h2>
        <ul>
          {() => mine.value.list.map((w) => (
            <li>
              <span><b translate="no">{w.name}</b> <span class="meta">{ago(w.at)}</span></span>
              <Chip cls={STATE[w.state][0]} label={STATE[w.state][1]} />
              {sure.value === w.id
                ? <span class="acts"><button type="button" class="danger" disabled={() => drop.busy.value} onClick={() => drop.run(w.id)}>Yes, take it back</button><button type="button" onClick={() => { sure.value = null; }}>Leave it</button></span>
                : <button type="button" class="linkbtn" onClick={() => { sure.value = w.id; }}>Take it back</button>}
              {w.reply && w.state === "declined" && <blockquote class="adquote" translate="no">{w.reply}</blockquote>}
            </li>
          ))}
        </ul>
        {() => drop.error.value && <p class="ferr" role="alert">{drop.error.value}</p>}
      </section>
    );
  };
  show(
    <>{() => (page.value.list.length ? (
      <>
        <div class="phead"><h1>Wins <Help><p>Sent in by the people who built them, and looked at by us before they are shown. That an extension was built because of the term is what its author says.</p><p>The launch day and the users are the store's. The day the term was first checked and the call on it are the scan's. Only those who sent theirs in are here, so this says nothing about how often it works out: the <a href="/record">track record</a> does.</p></Help></h1>{page.value.open && <Send />}</div>
        <p class="meta winlede">Extensions people built from a term they found here</p>
        <div class="winlist">{page.value.list.map((w) => <Win w={w} />)}</div>
      </>
    ) : <Empty open={page.value.open} />)}</>,
    first.own && <Own x={first.own} />,
    <>{() => mine.value.list.length > 0 && <Mine />}</>,
  );
  bindTips(app);
}
