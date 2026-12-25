/** /name: who has a name already, who comes near it, and whether it carries somebody's brand (src/naming.ts). ?name= fills in the form, ?id= is the extension that has the name itself; nothing is checked before the button is pressed, since a check is a use. */
import { LIST, NAMING } from "../../src/config";
import { idIn } from "../../src/items";
import type { NameAnswer, NameHit } from "../../src/me";
import { storeUrl, STORE_LABEL } from "../../src/stores";
import { action, setQuery, signal, type PageCtx } from "../../lean";
import { LoginForm } from "../components/login";
import { Chip, Help, Icon, plural } from "../components/ui";
import { me } from "../lib/me";
import { app, bindTips, fmt, q, send, show, title } from "../lib/site";

const LOOK = "s-heating", OK = "s-dormant";
const HOW: Record<NameHit["how"], (n: number) => string> = { same: () => "Same name", letter: () => "One letter apart", word: () => "1 word apart", words: (n) => `${n} words apart` };

const Line = ({ look, head, by }: { look: boolean; head: string; by?: string | null }) => <li>{look ? <Chip cls={LOOK} label={head} /> : <Chip cls={OK} label={head} />}{by && <span class="meta">{by}</span>}</li>;

const Result = ({ r, onTry }: { r: NameAnswer; onTry: (name: string) => void }) => (
  <>
    <section class="chkgroup">
      <h2 translate="no">{r.name}</h2>
      <ul>
        {r.same > 0
          ? <Line look head={r.same === 1 ? "1 extension has this name" : `${fmt(r.same)} extensions have this name`} by={r.most ? `The biggest has ${fmt(r.most)} ${plural(r.most, "user")}` : null} />
          : <Line look={false} head="No extension has this name" />}
        {r.near > 0 && <Line look={!r.same} head={r.near === 1 ? "1 name is close to it" : `${fmt(r.near)} names are close to it`} />}
        {r.letters > r.max && <Line look head={`The name has ${r.letters} characters`} by={`Chrome takes ${r.max} at most`} />}
        {r.brands.map((b) => (
          <li>
            {b.ok ? <Chip cls={OK} label={`${b.brand} is a brand, and the name says it only works with it`} /> : <Chip cls={LOOK} label={`${b.brand} is a brand, and the name reads as if it were theirs`} />}
            {b.better && <span class="nmbetter"><span class="meta">Better</span> <b translate="no">{b.better}</b> <button type="button" class="linkbtn" onClick={() => onTry(b.better!)}>Use this one</button></span>}
          </li>
        ))}
      </ul>
      {r.brands.length > 0 && <p class="meta nmrules"><span>What the store says about it</span> <a href="https://developer.chrome.com/docs/webstore/branding">Google's own brands</a> <a href="https://developer.chrome.com/docs/webstore/program-policies/impersonation-and-intellectual-property">Everybody else's</a></p>}
    </section>
    {r.rows.length > 0 && <section class="chkgroup">
      <h2>Who has it, or one like it</h2>
      <div class="scroll"><table>
        <thead><tr><th>extension</th><th class="n">users</th><th>match</th><th>store</th></tr></thead>
        <tbody>{r.rows.map((x) => (
          <tr>
            <td><span class="nmwho">{x.store === "chrome" ? <Icon id={x.id} px={16} /> : <span class="nmnoicon"></span>}<a class="t" href={x.store === "chrome" ? `/item?id=${x.id}` : storeUrl(x.store, x.id)} translate="no">{x.name}</a></span></td>
            <td class="n">{x.users === null ? "" : fmt(x.users)}</td><td class="nmhow">{HOW[x.how](x.n)}</td><td>{STORE_LABEL[x.store]}</td>
          </tr>
        ))}</tbody>
      </table></div>
      {r.same + r.near > r.rows.length && <p class="meta">{`The first ${r.rows.length} of ${fmt(r.same + r.near)}`}</p>}
    </section>}
    <p class="meta">{r.firefox ? `Chrome's names as of ${r.day}, Firefox's from the last daily read` : `Chrome's names as of ${r.day}. Firefox's are not read yet`}</p>
    <p class="acts"><a class="nmlink" href={`/launch?name=${q(r.name)}`}>Plan the launch with this name</a></p>
  </>
);

export default function namePage(ctx: PageCtx) {
  title("Check a name");
  const { user, login, closed } = me.peek();
  if (!user && login !== "off" && closed?.includes("names")) return show(<div class="spologin"><LoginForm heading="Log in to check a name" lede="See who in the Chrome and Firefox stores already has it, or one like it" /></div>);
  const id = idIn(ctx.query.get("id") ?? "") ?? "", name = signal(ctx.query.get("name") ?? ""), own = name.peek(), got = signal<NameAnswer | null>(null);
  // a name nobody knows yet does not stay in the address
  if (own || id) setQuery({});
  const run = action(() => send<NameAnswer>("/api/name", { name: name.peek(), id: name.peek().trim() === own.trim() ? id : "" }), { done: (r) => { got.value = r; } });
  const go = (e?: Event) => { e?.preventDefault(); if (name.peek().trim()) void run.run(); };
  show(
    <div class="phead"><h1>Check a name <Help>
      <p>Compares it with the name of every extension in the Chrome and Firefox stores, from our own daily lists. It does not ask the stores.</p>
      <p>A name counts as the same when the letters are, or when the part before a colon or a dash is. The list shows {LIST.rows} at most: the same names first, then the closest.</p>
      <p>The brands are a list of well-known ones, so a brand that is not on it goes unnoticed. This is not legal advice.</p>
    </Help></h1></div>,
    <div class="nmpg">
      <form class="fbar" onSubmit={go}>
        <label for="nmname">Name</label>
        <input id="nmname" name="name" required maxlength={NAMING.most} autocomplete="off" value={() => name.value} onInput={(e: Event) => { name.value = (e.target as HTMLInputElement).value; }} />
        <button type="submit" class="primary" disabled={() => run.busy.value}>Check</button>
      </form>
      <p class="meta">What you type is compared and not kept</p>
      {() => run.error.value && <p class="ferr" role="alert">{run.error.value}</p>}
      <div aria-live="polite">{() => got.value && <Result r={got.value} onTry={(n) => { name.value = n; go(); }} />}</div>
    </div>,
  );
  bindTips(app);
}
