/** /account: the person's name, their logins, personal tokens, the feed address and the devices logged in. One answer of /api/account draws it all. */
import { On } from "../components/on";
import { stopped } from "../lib/stopped";
import type { AccountPage, Way } from "../../src/me";
import { action, For, handleSubmit, Html, onMount, signal, toast, type Action } from "../../lean";
import { CopyButton } from "../components/copy";
import { ic } from "../components/icons";
import { WAY, whyNot } from "../components/login";
import { ProPart } from "../components/pro";
import { UsesLeft } from "../components/uses";
import { ago, device } from "../lib/when";
import { me, readMe } from "../lib/me";
import { BASE, data, go, load, send, show, title } from "../lib/site";

const PAGE = "/api/account";

/** What went wrong with the action above it, if something did. */
const Failed = ({ of }: { of: Action<never[], unknown> | Action<[string], unknown> | Action<[boolean], unknown> }) => <>{() => of.error.value && <p class="ferr" role="alert">{of.error.value}</p>}</>;

export default async function accountPage() {
  title("Account");
  if (!me.peek().user) return go(`/login?next=${encodeURIComponent(`${BASE}/account${location.search}${location.hash}`)}`);
  const first = await load<AccountPage>(PAGE);
  const p = signal(first);
  const change = (part: Partial<AccountPage>) => { p.value = { ...p.peek(), ...part }; };
  const clears = [PAGE];
  // connecting Google or GitHub comes back here, with the reason when it did not work
  const came = whyNot(new URLSearchParams(location.search).get("error"));

  const out = action(async () => { await send("/api/auth/sign-out"); data.clear(); await readMe(); }, { done: () => { location.href = "/"; } });

  // ---- profile
  const naming = signal(false);
  const rename = action((name: string) => send<{ name: string }>(`${PAGE}/name`, { name }, { clears }), { done: ({ name }) => { change({ name }); naming.value = false; void readMe(); } });
  const NameForm = () => {
    const box = <input name="name" aria-label="Name" required maxlength="60" autocomplete="name" value={p.peek().name} /> as HTMLInputElement;
    onMount(() => box.select());
    return (
      <form class="setrow" ref={(f: HTMLFormElement) => handleSubmit(f, (v) => rename.run(String(v.name)))}>
        {box}
        <span class="setacts"><button type="submit" class="primary" disabled={() => rename.busy.value}>Save</button><button type="button" onClick={() => { naming.value = false; rename.clear(); }}>Cancel</button></span>
      </form>
    );
  };

  // ---- the ways to log in
  const link = action(async (way: Exclude<Way, "email">) => {
    const { url } = await send<{ url: string }>("/api/auth/link-social", { provider: way, callbackURL: `${BASE}/account`, errorCallbackURL: `${BASE}/account` });
    location.href = url;
    await new Promise((r) => setTimeout(r, 8000));
  });
  const unlink = action((way: Exclude<Way, "email">) => send(`${PAGE}/unlink`, { way }, { clears }), { done: (_, way) => change({ linked: p.peek().linked.filter((x) => x !== way) }) });

  // ---- tokens
  const making = signal(false), made = signal<string | null>(null);
  const make = action((name: string) => send<{ token: string; row: AccountPage["tokens"][number] }>(`${PAGE}/token`, { name }, { clears }), {
    done: ({ token, row }) => { made.value = token; making.value = false; change({ tokens: [row, ...p.peek().tokens] }); },
  });
  const revoke = action((id: string) => send(`${PAGE}/token-revoke`, { id }, { clears }), { done: (_, id) => { change({ tokens: p.peek().tokens.filter((t) => t.id !== id) }); toast("Token revoked"); } });
  const TokenForm = () => {
    const box = <input name="name" aria-label="What the token is for" placeholder="Where you use it, e.g. Claude Code" required maxlength="60" /> as HTMLInputElement;
    onMount(() => box.focus());
    return (
      <form class="setrow" ref={(f: HTMLFormElement) => handleSubmit(f, (v) => make.run(String(v.name)))}>
        {box}
        <span class="setacts"><button type="submit" class="primary" disabled={() => make.busy.value}>Make the token</button><button type="button" onClick={() => { making.value = false; make.clear(); }}>Cancel</button></span>
      </form>
    );
  };

  // ---- the feed, the devices, the end
  const feedUrl = () => `${location.origin}/feed.xml?k=${p.value.feed}`;
  const reset = action(() => send<{ feed: string }>(`${PAGE}/feed`, {}, { clears }), { done: ({ feed }) => { change({ feed }); toast("New address, the old one no longer works"); } });
  const end = action((id: string) => send(`${PAGE}/session-end`, { id }, { clears }), { done: (_, id) => change({ sessions: p.peek().sessions.filter((s) => s.id !== id) }) });
  const mails = action((on: boolean) => send<{ mails: boolean }>(`${PAGE}/mails`, { on }, { clears }), { done: change });
  const weekly = action((on: boolean) => send<Pick<AccountPage, "weekly" | "plan">>(`${PAGE}/weekly`, { on }, { clears }), { done: change });
  const tongue = action((lang: "en" | "zh") => send<{ lang: "en" | "zh" }>(`${PAGE}/lang`, { lang }, { clears }), { done: change });
  const sure = signal(false), stale = signal(false);
  const erase = action(() => send(`${PAGE}/delete`), {
    done: () => { location.href = "/"; },
    failed: (e) => { stale.value = !!(e as { body?: { again?: boolean } }).body?.again; },
  });

  show(
    <div class="setpage">
      <div class="phead"><h1>Account</h1><button type="button" disabled={() => out.busy.value} onClick={() => out.run()}>Log out</button></div>
      <Failed of={out} />

      <section class="set">
        <div class="setname"><h2>Profile</h2></div>
        <div>
          {() => (naming.value ? <NameForm /> : <div class="setrow"><span><span translate="no">{p.value.name || p.value.email.split("@")[0]}</span><small>Name</small></span><button type="button" onClick={() => { naming.value = true; }}>Change</button></div>)}
          <Failed of={rename} />
          <div class="setrow"><span><span translate="no">{first.email}</span><small>{`Confirmed, joined ${first.created.slice(0, 10)}`}</small></span></div>
        </div>
      </section>

      <UsesLeft />
      <ProPart />

      <section class="set">
        <div class="setname"><h2>Ways to log in</h2></div>
        <div>
          {(["google", "github"] as const).filter((w) => first.ways.includes(w) || first.linked.includes(w)).map((w) => (
            <div class="setrow">
              <span class="setway"><Html html={WAY[w].mark} />{WAY[w].name}</span>
              {() => (p.value.linked.includes(w)
                ? <button type="button" disabled={() => unlink.busy.value} onClick={() => unlink.run(w)}>Disconnect</button>
                : <button type="button" disabled={() => link.busy.value} onClick={() => link.run(w)}>Connect</button>)}
            </div>
          ))}
          {first.ways.includes("email") && <div class="setrow"><span class="setway"><Html html={ic("mail")} />A code by e-mail</span><span class="meta">Always works</span></div>}
          {came && <p class="ferr" role="alert">{came}</p>}
          <Failed of={link} /><Failed of={unlink} />
        </div>
      </section>

      <section class="set">
        <div class="setname"><h2>Personal tokens</h2><p>{stopped("mcp") ? "The Chrome extension reads the data with one" : "The Chrome extension and AI clients read the data with one"}</p></div>
        <div>
          {() => made.value && (
            <div class="setnew">
              <p>This token is shown once. Copy it now</p>
              <div class="setcode"><code translate="no">{made.value}</code><CopyButton primary text={() => made.peek()!} label="Copy" said="Token copied" /><button type="button" onClick={() => { made.value = null; }}>Done</button></div>
            </div>
          )}
          <For each={() => p.value.tokens} key={(t) => t.id}>
            {(t) => (
              <div class="setrow">
                <span><span translate="no">{t.value.name}</span><small>{() => (t.value.used ? `Used ${ago(t.value.used)}` : "Not used yet")}</small></span>
                <button type="button" class="quiet" aria-label={`Revoke ${t.value.name}`} disabled={() => revoke.busy.value} onClick={() => revoke.run(t.value.id)}>Revoke</button>
              </div>
            )}
          </For>
          <Failed of={revoke} />
          {() => (making.value ? <TokenForm /> : <button type="button" class="setadd" onClick={() => { making.value = true; made.value = null; }}><Html html={ic("plus")} />New token</button>)}
          <Failed of={make} />
        </div>
      </section>

      <On f="feed"><section class="set">
        <div class="setname"><h2>Feed</h2><p>For a feed reader. The address reads the alerts and nothing else. Reset it if it gets out</p></div>
        <div>
          <div class="setcode"><code translate="no">{() => feedUrl().replace(/^https?:\/\//, "")}</code><CopyButton text={feedUrl} label="Copy" said="Feed address copied" /><button type="button" disabled={() => reset.busy.value} onClick={() => reset.run()}>Reset</button></div>
          <Failed of={reset} />
        </div>
      </section></On>

      <section class="set" id="mails">
        <div class="setname"><h2>Mails</h2></div>
        <div>
          {first.weekly !== null && <On f="weekly"><div class="setrow">
            <span><span>What changed for the terms and extensions you follow</span><small>{() => { const { every, next } = p.value.plan, how = every === 1 ? "every day" : `every ${every} days`; return me.value.user?.past?.ended.includes("weekly") ? "None now. It takes Pro since your free trial is over" : p.value.weekly ? `On. One mail ${how}, the next on ${next}, none when nothing changed` : `Off. One mail ${how}, none when nothing changed`; }}</small><On f="mine"><small>Also new extensions much like one on My extensions</small></On></span>
            <button type="button" aria-label={() => (p.value.weekly ? "Turn off the scheduled mail" : "Turn on the scheduled mail")} disabled={() => weekly.busy.value || (!p.value.weekly && !!me.value.user?.past?.ended.includes("weekly"))} onClick={() => weekly.run(!p.peek().weekly)}>{() => (p.value.weekly ? "Turn off" : "Turn on")}</button>
          </div></On>}
          <div class="setrow">
            <span><span>News about the service, such as planned maintenance</span><small>{() => (p.value.mails ? "On" : "Off")}</small></span>
            <button type="button" disabled={() => mails.busy.value} onClick={() => mails.run(!p.peek().mails)}>{() => (p.value.mails ? "Turn off" : "Turn on")}</button>
          </div>
          <div class="setrow">
            <span>Language of our mails</span>
            <span class="adseg" role="group" aria-label="Language of our mails">{([["en", "English"], ["zh", "中文"]] as const).map(([l, name]) => <button type="button" translate="no" aria-pressed={() => String((p.value.lang ?? "en") === l)} disabled={() => tongue.busy.value} onClick={() => tongue.run(l)}>{name}</button>)}</span>
          </div>
          <Failed of={weekly} /><Failed of={mails} /><Failed of={tongue} />
        </div>
      </section>

      <section class="set">
        <div class="setname"><h2>Logged in on</h2></div>
        <div>
          <For each={() => p.value.sessions} key={(s) => s.id}>
            {(s) => (
              <div class="setrow">
                <span><span>{device(s.value.agent)}</span><small>{s.value.here ? "This device" : ago(Date.parse(s.value.seen))}</small></span>
                {!s.value.here && <button type="button" class="quiet" disabled={() => end.busy.value} onClick={() => end.run(s.value.id)}>Log out</button>}
              </div>
            )}
          </For>
          <Failed of={end} />
        </div>
      </section>

      <section class="set">
        <div class="setname"><h2>Delete the account</h2></div>
        <div>
          <div class="setrow">
            <span class="meta">Your tokens and your details go with it. This cannot be undone</span>
            {() => (sure.value
              ? <span class="setacts"><button type="button" class="danger" disabled={() => erase.busy.value} onClick={() => erase.run()}>Yes, delete it</button><button type="button" onClick={() => { sure.value = false; erase.clear(); }}>Keep it</button></span>
              : <button type="button" class="quiet red" onClick={() => { sure.value = true; }}>Delete</button>)}
          </div>
          <Failed of={erase} />
          {() => stale.value && <button type="button" onClick={async () => { await out.run(); }}>Log out and in again</button>}
        </div>
      </section>
    </div>,
  );
}
