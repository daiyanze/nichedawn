/** /launch: where to tell people about a new extension, what each place asks, and a prompt for the reader's own AI (src/launch.ts). Open to everybody; nothing typed here leaves the browser. */
import { kitFrom, launchPrompt, LEFT_OUT, nextLaunchDay, NO_KIT, placesFor, readKit, type Kit, type Place, type When } from "../../src/launch";
import { bindValue, effect, setQuery, signal, type PageCtx } from "../../lean";
import { CopyButton } from "../components/copy";
import { On } from "../components/on";
import { Help } from "../components/ui";
import { app, bindTips, kept, q, show, title } from "../lib/site";
import { lang } from "../shell/i18n";

const PARTS: [When, string][] = [["now", "Do these now"], ["launch", "In the launch week"], ["later", "Later"]];
const KEY = "launch";

export default function launchPage(ctx: PageCtx) {
  title("Launch helper");
  const was = readKit(kept.get(KEY)), given = kitFrom(ctx.query, was.kit), start = given ?? was.kit;
  // the address has done its part: a reload must not undo what was typed since
  if (given) setQuery({});
  const name = signal(start.name), words = signal(start.words), term = signal(start.term), link = signal(start.link), site = signal(start.site);
  const dev = signal(start.dev), zh = signal(kept.get(KEY) ? start.zh : lang === "zh"), done = signal<string[]>(given && given.name !== was.kit.name ? [] : was.done);
  const kit = (): Kit => ({ name: name.value.trim(), words: words.value.trim(), term: term.value.trim(), link: link.value.trim(), site: site.value.trim(), dev: dev.value, zh: zh.value });
  effect(() => {
    const k = kit(), d = done.value;
    kept.set(KEY, JSON.stringify(k) === JSON.stringify(NO_KIT) && !d.length ? null : JSON.stringify({ kit: k, done: d }));
  });
  const clear = () => { for (const s of [name, words, term, link, site]) s.value = ""; dev.value = false; zh.value = lang === "zh"; done.value = []; };
  const list = () => placesFor({ dev: dev.value, zh: zh.value });
  const tick = (id: string, on: boolean) => { done.value = on ? [...done.peek(), id] : done.peek().filter((x) => x !== id); };
  const here = nextLaunchDay(Date.now()).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

  const One = ({ p }: { p: Place }) => (
    <li class={() => ({ lnone: true, lndone: done.value.includes(p.id) })}>
      <input type="checkbox" id={`ln-${p.id}`} aria-labelledby={`lnn-${p.id}`} checked={done.peek().includes(p.id)} onChange={(e: Event) => tick(p.id, (e.target as HTMLInputElement).checked)} />
      <div class="lnbody">
        <h3><a id={`lnn-${p.id}`} href={p.url} translate="no">{p.name}</a><span class="meta">{p.cost}</span></h3>
        {p.ahead && <p class="lnahead">{p.ahead}</p>}
        <ul>{p.rules.flatMap((r, i) => [<li>{r}</li>, i === 0 && p.id === "producthunt" && <li>{`That is ${here} where you are`}</li>])}</ul>
        <p class="meta small lnsrc"><span>{p.checked ? `Read on ${p.checked}` : "Not confirmed by the site itself"}</span>{p.source.map(([label, url]) => <a href={url}>{label}</a>)}</p>
      </div>
      <CopyButton text={() => launchPrompt(p, kit(), lang)} label={p.own ? "Copy prep prompt" : "Copy prompt"} said="Prompt copied" />
    </li>
  );
  const Field = ({ id, label, s, rows, ...more }: { id: string; label: string; s: typeof name; rows?: number; placeholder?: string; inputmode?: string }) => (
    <>
      <label for={id}>{label}</label>
      {rows
        ? <textarea id={id} rows={rows} maxlength={500} ref={(el: HTMLTextAreaElement) => { bindValue(el, s); }} {...more}></textarea>
        : <input id={id} maxlength={300} autocomplete="off" ref={(el: HTMLInputElement) => { bindValue(el, s); }} {...more} />}
    </>
  );
  const Check = ({ label, s }: { label: string; s: typeof dev }) => <label class="rqkind"><input type="checkbox" ref={(el: HTMLInputElement) => { bindValue(el, s); }} /><span>{label}</span></label>;

  show(
    <div class="phead"><h1>Launch helper <Help><p>The rules come from each site's own pages, read on the day shown. They change, so open the link before you post.</p><p>The prompts are for an AI of your own, such as Claude or ChatGPT. This site does not run one. Where a site does not take text from an AI, the prompt only asks you questions and checks your draft.</p></Help></h1></div>,
    <div class="ln">
      <form class="lnform" onSubmit={(e: Event) => e.preventDefault()}>
        <h2>Your extension</h2>
        <Field id="lnname" label="Name" s={name} />
        <On f="names"><p class="meta small"><a class="nmlink" href={() => `/name?name=${q(name.value.trim())}`}>See if the name is taken</a></p></On>
        <Field id="lnwords" label="What it does" s={words} rows={3} placeholder="Saves a ChatGPT chat as a PDF" />
        <Field id="lnterm" label="The term people search for" s={term} />
        <Field id="lnlink" label="Store link" s={link} inputmode="url" />
        <Field id="lnsite" label="Your website (optional)" s={site} inputmode="url" />
        <Check label="Made for developers" s={dev} />
        <Check label="For people who read Chinese" s={zh} />
        <p class="meta small">This goes into the prompts. It stays in this browser and is not sent to us</p>
        <p><button type="button" class="linkbtn" onClick={clear}>Clear it all</button></p>
      </form>
      <div class="lnlist">
        <p class="meta" aria-live="polite">{() => { const all = list(); return `${all.filter((p) => done.value.includes(p.id)).length} of ${all.length} done`; }}</p>
        {() => {
          const all = list();
          return PARTS.map(([w, head]) => <section><h2>{head}</h2><ul class="lnul">{all.filter((p) => p.when === w).map((p) => <One p={p} />)}</ul></section>);
        }}
        <section class="lnnot">
          <h2>Leave these out</h2>
          <dl>{LEFT_OUT.map((x) => <div><dt>{x.name}</dt><dd>{x.why} {x.source && <a href={x.source}>Its rules</a>}</dd></div>)}</dl>
        </section>
        <p class="meta">Built it from a term you found here? <a href="/wins/new">Send it in for the Wins page</a></p>
      </div>
    </div>,
  );
  bindTips(app);
}
