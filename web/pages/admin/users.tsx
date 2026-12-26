/** /admin/users: everyone with an account, who stands out, and what can be done about them. ?q= ?show= ?id= are the state of the page. */
import type { AdminUser, AdminUserPage, AdminUsers, Feature, UserState } from "../../../src/me";
import { action, computed, For, Html, listen, onMount, setQuery, signal, type PageCtx } from "../../../lean";
import { ic } from "../../components/icons";
import { bars } from "../../components/bars";
import { FEATURE } from "../../lib/features";
import { ago, clock } from "../../lib/when";
import { choose, choosingFor, chosen, setChosen } from "../../lib/mailing";
import { app, data, fmt, load, q, send, show, title } from "../../lib/site";

const LIST = "/api/admin/users", ONE = "/api/admin/user";
const SHOW: [id: string, label: string][] = [["all", "All"], ["odd", "Stand out"], ["banned", "Banned"], ["admin", "Administrators"]];
const STATE: Record<UserState, string> = { ok: "Fine", odd: "Stands out", banned: "Banned", admin: "Administrator" };
const DID: Record<string, string> = { "user-logout": "Logged out everywhere", "user-tokens": "Tokens revoked", "user-ban": "Banned", "user-unban": "Ban lifted", "held:on": "Real charges on", "held:off": "Real charges off" };
/** What a line of the log says. Setting a day's uses is written down as user-uses:<feature or all>:<number>. */
const Did = ({ what }: { what: string }) => {
  const [did, of, n] = what.split(":");
  if (did === "user-trial") return <span>{of === "0" ? "Trial ended" : `Trial of ${of} days given`}</span>;
  return did === "user-uses" ? <span><span>{of === "all" ? "All features" : FEATURE[of as Feature] ?? of}</span> <span>{`set to ${fmt(Number(n))} today`}</span></span> : <span>{DID[what] ?? did}</span>;
};
const WAYS: Record<string, string> = { google: "Google", github: "GitHub" };

const waysOf = (u: AdminUser) => (u.ways.length ? u.ways.map((w) => WAYS[w] ?? w).join(", ") : "E-mail");
/** Every day of the last two weeks, the ones without a request too. */
const lastDays = (u: AdminUserPage) => Array.from({ length: 14 }, (_, i) => new Date(Date.now() - (13 - i) * 864e5).toISOString().slice(0, 10))
  .map((day) => { const d = u.days.find((x) => x.day === day); return { at: day.slice(5), n: d ? d.web + d.token : 0 }; });
/** Only a state that asks for a look carries a dot. */
const State = ({ of }: { of: UserState }) => (of === "odd" || of === "banned" ? <span class={`chipst u-${of}`}><i></i>{STATE[of]}</span> : <span>{STATE[of]}</span>);

export default async function usersPage(ctx: PageCtx) {
  title("People");
  const find = signal(ctx.query.get("q") ?? ""), kind = signal(ctx.query.get("show") ?? "all"), picked = signal<string | null>(ctx.query.get("id"));
  const address = (from = 0) => `${LIST}?show=${q(kind.peek())}&q=${q(find.peek().trim())}${from ? `&from=${from}` : ""}`;
  const list = signal(await load<AdminUsers>(address()));
  const keep = () => setQuery({ q: find.peek().trim(), show: kind.peek() === "all" ? "" : kind.peek(), id: picked.peek() ?? "" });

  // typing asks once it pauses; an answer to an older question is dropped
  let asked = 0, timer = 0;
  const more = action(async (from: number) => {
    const n = ++asked, got = await load<AdminUsers>(address(from));
    if (n === asked) list.value = from ? { ...got, users: [...list.peek().users, ...got.users] } : got;
  });
  const again = () => { keep(); asked++; clearTimeout(timer); timer = window.setTimeout(() => void more.run(0), 200); };

  const one = signal<AdminUserPage | null>(null), sure = signal(false);
  // the feature whose count is being changed, the ones changed since this person was opened (they stay in the table at 0), and whether all are about to go to 0
  const editing = signal<Feature | null>(null), touched = new Set<Feature>(), clearing = signal(false);
  const open = action(async (id: string) => { const url = `${ONE}?id=${q(id)}`; data.clear(url); const u = await load<AdminUserPage>(url); if (picked.peek() === id) one.value = u; });
  // the person slides in over the list from the right. A press on another row changes who it is, one beside it closes it
  let from: Element | null = null;
  const pick = (id: string | null) => {
    if (id === picked.peek()) return;
    if (id && !picked.peek()) from = document.activeElement;
    picked.value = id;
    sure.value = clearing.value = false;
    editing.value = null;
    touched.clear();
    keep();
    if (id) { one.value = null; side.scrollTop = 0; side.focus({ preventScroll: true }); void open.run(id); }
    else if (side.contains(document.activeElement) && from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true });
  };
  listen(document, "keydown", (e) => { if (e.key === "Escape" && !e.defaultPrevented && picked.peek() && (document.activeElement === document.body || app.contains(document.activeElement))) pick(null); });
  listen(document, "click", (e) => { const at = e.composedPath(); if (picked.peek() && at.includes(app) && !at.includes(side) && !at.some((x) => x instanceof HTMLTableRowElement)) pick(null); });
  if (picked.peek()) await open.run(picked.peek()!);

  const every = signal(false);
  /** Shows a person as they are after a change. */
  const changed = (u: AdminUserPage) => {
    data.clear();
    sure.value = clearing.value = false;
    editing.value = null;
    if (picked.peek() === u.id) one.value = u;
    list.value = { ...list.peek(), users: list.peek().users.map((x) => (x.id === u.id ? u : x)) };
  };
  const count = action((id: string, feature: Feature | "all", n: number) => send<AdminUserPage>("/api/admin/user-uses", { id, feature, n }), {
    // the rows stay where they are: the answer puts the most used first
    done: (u) => { const was = one.peek()?.id === u.id ? one.peek()!.features.map((f) => f.id) : []; changed({ ...u, features: was.length ? was.map((id) => u.features.find((f) => f.id === id)!) : u.features }); },
  });
  const setTo = async (u: AdminUserPage, feature: Feature | "all", n: number) => {
    for (const f of u.features) if (feature === "all" ? f.today > 0 : f.id === feature) touched.add(f.id);
    await count.run(u.id, feature, n);
    if (feature !== "all") side.querySelector<HTMLElement>(`[data-change="${feature}"]`)?.focus({ preventScroll: true });
  };
  const SetUses = ({ u, f }: { u: AdminUserPage; f: AdminUserPage["features"][number] }) => {
    const box = <input type="number" min="0" step="1" required inputmode="numeric" aria-label="Uses today" value={String(f.today)} /> as HTMLInputElement;
    onMount(() => box.select());
    return (
      <form onSubmit={(e: Event) => { e.preventDefault(); void setTo(u, f.id, box.valueAsNumber); }} onKeyDown={(e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); editing.value = null; } }}>
        <label>Uses today{box}</label>
        <button type="submit" disabled={() => count.busy.value}>Save</button>
        <button type="button" disabled={() => count.busy.value} onClick={() => setTo(u, f.id, 0)}>Set to 0</button>
      </form>
    );
  };
  /** What one person did with each feature, next to what they may. */
  const Uses = ({ u }: { u: AdminUserPage }) => {
    const used = u.features.filter((f) => f.n > 0 || touched.has(f.id)), today = u.features.some((f) => f.today > 0), limited = u.features.some((f) => f.limit !== null);
    return (
      <section class="adperf">
        <h3>Use of each feature</h3>
        {() => (every.value || used.length > 0) && <table>
          <thead><tr><th>Feature</th><th class="n">Today</th><th class="n">14 days</th><th></th></tr></thead>
          <tbody>{(every.value ? u.features : used).map((f) => (<>
            <tr class={{ full: !!f.limit && f.today >= f.limit }}><td>{FEATURE[f.id]}</td><td class="n">{f.limit === 0 ? "Closed" : f.limit ? `${fmt(f.today)} / ${fmt(f.limit)}` : fmt(f.today)}</td><td class="n">{fmt(f.n)}</td>
              <td class="n"><button type="button" class="linkbtn" data-change={f.id} aria-label={`Change today's uses: ${FEATURE[f.id]}`} aria-expanded={() => String(editing.value === f.id)} onClick={() => { editing.value = editing.peek() === f.id ? null : f.id; }}>Change</button></td></tr>
            {() => editing.value === f.id && <tr class="adset"><td colspan={4}><SetUses u={u} f={f} /></td></tr>}
          </>))}</tbody>
        </table>}
        {!used.length && <p class="meta">Nothing used in 14 days</p>}
        {() => (clearing.value
          ? <p class="acts"><button type="button" disabled={() => count.busy.value} onClick={() => setTo(u, "all", 0)}>Yes, set all to 0</button><button type="button" onClick={() => { clearing.value = false; }}>Cancel</button></p>
          : today && <button type="button" class="linkbtn adzero" onClick={() => { clearing.value = true; }}>Set all of today to 0</button>)}
        {() => count.error.value && <p class="ferr" role="alert">{count.error.value}</p>}
        {used.length < u.features.length && <button type="button" class="linkbtn" onClick={() => { every.value = !every.value; }}>{() => (every.value ? "Only what was used" : `Show all ${u.features.length}`)}</button>}
        <p class="meta">{u.state === "admin" ? "Administrators have no limits" : !limited ? "No feature has a limit" : u.inForce ? `The number after the slash is the limit a day. It starts again at ${clock(u.resets, u.resets)}` : "The number after the slash is the limit a day. Uses are only counted for now, nobody is stopped"}</p>
      </section>
    );
  };
  const act = action((what: "logout" | "tokens" | "ban" | "unban", id: string) => send<AdminUserPage>(`/api/admin/user-${what}`, { id }), { done: changed });

  const trial = action((id: string, days: number) => send<AdminUserPage>("/api/admin/user-trial", { id, days }), { done: changed });

  const person = (u: AdminUserPage | null, failed: string | null) => {
    if (!u) return !picked.peek() ? null : failed ? <p class="ferr" role="alert">{failed}</p> : <p class="meta">Loading</p>;
    const stopped = u.days.at(-1)?.limited ?? 0, times = u.usual ? Math.round(u.today / u.usual) : 0;
    const rows: [string, string][] = [
      ["Last used", u.last ? ago(u.last) : "Not yet"], ["Requests today", fmt(u.today)], ["Stopped by the limit", fmt(stopped)],
      ["Extensions shown today", u.rows.limit === null ? fmt(u.rows.today) : `${fmt(u.rows.today)} / ${fmt(u.rows.limit)}`],
      ["Extensions shown in 30 days", u.rows.monthLimit === null ? fmt(u.rows.month) : `${fmt(u.rows.month)} / ${fmt(u.rows.monthLimit)}`],
      ["Tokens", String(u.tokens)], ["Devices logged in", String(u.sessions)], ...(u.credits ? [["Credits left", fmt(u.credits)] as [string, string]] : []), ...(u.pro ? [["Pro until", new Date(u.pro).toISOString().slice(0, 10)] as [string, string]] : []), ...(u.trial ? [[u.trial > Date.now() ? "Trial until" : "Trial ended", new Date(u.trial).toISOString().slice(0, 10)] as [string, string]] : []),
    ];
    return (
      <>
        <h2 translate="no">{u.email}</h2>
        <p class="meta">{`${waysOf(u)}, joined ${u.created.slice(0, 10)}`}</p>
        <dl class="adfacts">{rows.map(([k, v]) => <div><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {u.days.length > 0 && <figure class="adbars"><Html html={bars(lastDays(u))} /><figcaption class="meta">Requests a day</figcaption></figure>}
        <Uses u={u} />
        {!u.pro && <p class="acts">
          <button type="button" disabled={() => trial.busy.value} onClick={() => trial.run(u.id, u.trialDays)}>{u.trial && u.trial > Date.now() ? `Start the trial again, ${u.trialDays} days` : `Give a trial of ${u.trialDays} days`}</button>
          {!!u.trial && u.trial > Date.now() && <button type="button" disabled={() => trial.busy.value} onClick={() => trial.run(u.id, 0)}>End the trial</button>}
        </p>}
        {() => trial.error.value && <p class="ferr" role="alert">{trial.error.value}</p>}
        {u.state === "odd" && <p><span class="chipst u-odd"><i></i>{times > 1 ? `${times} times what people usually read in a day` : "Far more than people usually read in a day"}</span></p>}
        {u.state !== "admin" && (
          <p class="acts">
            {() => (sure.value
              ? <><button type="button" class="danger" disabled={() => act.busy.value} onClick={() => act.run("ban", u.id)}>Yes, ban</button><button type="button" onClick={() => { sure.value = false; }}>Cancel</button></>
              : <>
                <button type="button" disabled={() => act.busy.value || !u.sessions} onClick={() => act.run("logout", u.id)}>Log out everywhere</button>
                <button type="button" disabled={() => act.busy.value || !u.tokens} onClick={() => act.run("tokens", u.id)}>Revoke the tokens</button>
                {u.state === "banned" ? <button type="button" disabled={() => act.busy.value} onClick={() => act.run("unban", u.id)}>Lift the ban</button> : <button type="button" class="plainred" onClick={() => { sure.value = true; }}>Ban</button>}
              </>)}
          </p>
        )}
        {() => act.error.value && <p class="ferr" role="alert">{act.error.value}</p>}
        {u.log.length > 0 && <ul class="adlog">{u.log.map((l) => <li><Did what={l.what} /><span class="meta">{ago(l.at)}</span></li>)}</ul>}
      </>
    );
  };

  const side = (
    <aside class={() => (picked.value ? "adside on" : "adside")} inert={() => !picked.value} tabindex={-1} aria-label="Account">
      <button type="button" class="adsideX" aria-label="Close" title="Close" onClick={() => pick(null)}><Html html={ic("close")} /></button>
      <div class="adone">{() => person(one.value, open.error.value)}</div>
    </aside>
  ) as HTMLElement;

  /** Everybody the search and the filter mean, also those further down than what is shown. */
  const whole = action(() => load<{ ids: string[] }>(address().replace(LIST, "/api/admin/user-ids")), { done: (r) => choose(r.ids, true) });
  const rows = computed(() => list.value.users);
  show(
    <div class="phead"><h1>People</h1><a class="btn" href={() => `/api/admin/users.csv?show=${q(kind.value)}&q=${q(find.value.trim())}`} download><Html html={ic("download")} />Export CSV</a></div>,
    <div class="adfind">
      <input type="search" aria-label="Search by address or name" placeholder="Address or name" value={find.peek()} onInput={(e: Event) => { find.value = (e.target as HTMLInputElement).value; again(); }} />
      <span class="adseg" role="group" aria-label="Show">{SHOW.map(([id, label]) => (
        <button type="button" aria-pressed={() => String(kind.value === id)} onClick={() => { kind.value = id; again(); }}>{label}{() => (id === "odd" && list.value.odd ? <span class="n">{list.value.odd}</span> : null)}</button>
      ))}</span>
    </div>,
    <div class="adusers">
      <div class="adlist">
        <table>
          <thead><tr><th><span class="mlpick"><input type="checkbox" aria-label="Choose all shown" checked={() => rows.value.length > 0 && rows.value.every((u) => chosen.value.has(u.id))} onChange={(e: Event) => choose(rows.peek().map((u) => u.id), (e.target as HTMLInputElement).checked)} />Address</span></th><th>Login</th><th>Joined</th><th>Last used</th><th class="n">Today</th><th class="n">Tokens</th><th>State</th></tr></thead>
          <tbody>
            <For each={() => rows.value} key={(u) => u.id}>
              {(u) => (
                <tr aria-selected={() => String(picked.value === u.value.id)} onClick={() => pick(u.value.id)}>
                  <td><span class="mlpick"><input type="checkbox" aria-label={`Choose ${u.value.email}`} checked={() => chosen.value.has(u.value.id)} onClick={(e: Event) => e.stopPropagation()} onChange={(e: Event) => choose([u.value.id], (e.target as HTMLInputElement).checked)} /><button type="button" class="linkbtn" translate="no">{() => u.value.email}</button></span></td><td>{() => waysOf(u.value)}</td><td>{() => u.value.created.slice(0, 10)}</td>
                  <td>{() => (u.value.last ? ago(u.value.last) : "Not yet")}</td><td class="n">{() => fmt(u.value.today)}</td><td class="n">{() => u.value.tokens}</td><td>{() => <State of={u.value.state} />}</td>
                </tr>
              )}
            </For>
          </tbody>
        </table>
        {() => !list.value.users.length && <p class="meta">{list.value.all ? "Nobody matches" : "Nobody has an account yet"}</p>}
        {() => list.value.users.length > 0 && list.value.users.length < list.value.found && <button type="button" disabled={() => more.busy.value} onClick={() => more.run(list.peek().users.length)}>{`Show more, ${fmt(list.value.found - list.value.users.length)} left`}</button>}
        {() => more.error.value && <p class="ferr" role="alert">{more.error.value}</p>}
      </div>
    </div>,
    <>{() => (chosen.value.size > 0 || choosingFor.value) && (
      <div class="adlimbar">
        <span>{`${fmt(chosen.value.size)} chosen`}</span><a class="btn primary" href={choosingFor.value ? `/admin/mail/edit?id=${choosingFor.value}` : "/admin/mail/edit"}>{choosingFor.value ? "Back to the mail" : "Write a mail"}</a>
        {list.value.found > list.value.users.length && chosen.value.size < list.value.found && <button type="button" disabled={() => whole.busy.value} onClick={() => whole.run()}>{`Choose all ${fmt(list.value.found)}`}</button>}
        <button type="button" onClick={() => setChosen([], null)}>Clear</button>
        {() => whole.error.value && <p class="ferr" role="alert">{whole.error.value}</p>}
      </div>
    )}</>,
    side,
  );
}
