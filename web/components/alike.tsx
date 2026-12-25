/** Under one of My extensions: the new extensions that look like it (src/alike.ts), what is alike, and a way to say that one is no copy. */
import type { AlikeHit, AlikePage } from "../../src/me";
import { action, signal } from "../../lean";
import { storePage } from "../lib/links";
import { fmt, send } from "../lib/site";
import { Facts, Icon, plural } from "./ui";

/** Shown before "Show all" is pressed. */
const FEW = 3;
const HOW: Record<AlikeHit["how"], (n: number) => string> = { same: () => "Same name", letter: () => "One letter apart", word: () => "1 word apart", words: (n) => `${n} words apart` };

const How = () => (
  <details class="alhow"><summary>How to report a copy</summary>
    <ol>
      <li>Compare the two pages in the store. A similar name alone breaks no rule</li>
      <li>If it passes itself off as yours, log in to the store and flag it at the bottom of its page</li>
      <li>If it uses your text, pictures, code or trademark, send Google the form for that</li>
    </ol>
    <p class="allinks"><a href="https://support.google.com/chrome_webstore/answer/7508032">Google's steps</a> <a href="https://support.google.com/legal/troubleshooter/1114905?#ts=1115658%2C1115673%2C12975998">Copyright and trademark form</a> <a href="https://developer.chrome.com/docs/webstore/program-policies/impersonation-and-intellectual-property">The store's rule on impersonation</a></p>
  </details>
);

/** `page`: null while it is read, or when it could not be. `item`: the one on the list. */
export function Alike({ item, page }: { item: string; page: AlikePage }) {
  const mine = signal(page.list[item] ?? { hits: [], more: 0, passed: [] }), whole = signal(false), marked = signal(false);
  const mark = action(({ x, on }: { x: AlikeHit; on: boolean }) => send("/api/account/mine-pass", { item, other: x.id, on }).then(() => ({ x, on })), { done: ({ x, on }) => {
    const { hits, passed, more } = mine.peek(), drop = (l: AlikeHit[]) => l.filter((h) => h.id !== x.id), put = (l: AlikeHit[]) => [...l, x].sort((a, b) => b.alike - a.alike);
    mine.value = on ? { more, hits: drop(hits), passed: put(passed) } : { more, hits: put(hits), passed: drop(passed) };
    if (!mine.peek().passed.length) marked.value = false;
  } });
  const One = ({ x, passed }: { x: AlikeHit; passed: boolean }) => (
    <li>
      <Icon id={x.id} px={24} />
      <div>
        <p><a class="alname" href={`/item?id=${x.id}`} translate="no">{x.name}</a></p>
        <p class="alsum" translate="no">{x.summary}</p>
        <p class="meta"><Facts>{HOW[x.how](x.n)}{`Descriptions ${x.alike}% alike`}{`Launched ${x.created}`}{x.users !== null && `${fmt(x.users)} ${plural(x.users, "user")}`}</Facts></p>
        <p class="acts"><a href={storePage(x.id)} translate="yes">Open in the store</a><button type="button" class="linkbtn" disabled={() => mark.busy.value} onClick={() => mark.run({ x, on: !passed })}>{passed ? "Undo" : "Not a copy"}</button></p>
      </div>
    </li>
  );
  return (
    <section class="alike">
      {() => {
        const { hits, more, passed } = mine.value, n = hits.length + more;
        return <>
          {n > 0
            ? <>
              <h3>{n === 1 ? "1 new extension looks much like it" : `${fmt(n)} new extensions look much like it`}</h3>
              <ul>{(whole.value ? hits : hits.slice(0, FEW)).map((x) => <One x={x} passed={false} />)}</ul>
              {!whole.value && hits.length > FEW && <p><button type="button" class="linkbtn" onClick={() => { whole.value = true; }}>{`Show all ${hits.length}`}</button></p>}
              {more > 0 && whole.value && <p class="meta">{`The ${hits.length} most alike of ${fmt(n)}`}</p>}
              <How />
            </>
            : <p class="meta">{page.days === 1 ? "No extension launched in the last day looks much like it" : `No extension launched in the last ${page.days} days looks much like it`}</p>}
          {passed.length > 0 && <p><button type="button" class="linkbtn" aria-expanded={() => String(marked.value)} onClick={() => { marked.value = !marked.peek(); }}>{`${passed.length} marked as not a copy`}</button></p>}
          {marked.value && <ul>{passed.map((x) => <One x={x} passed />)}</ul>}
        </>;
      }}
      {() => mark.error.value && <p class="ferr" role="alert">{mark.error.value}</p>}
    </section>
  );
}
