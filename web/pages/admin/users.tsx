/** /admin/users: everyone with an account, who stands out, and what can be done about them. ?q= ?show= ?id= are the state of the page. */
import type { AdminUser, AdminUserPage, AdminUsers, UserState } from "../../../src/me";
import { action, computed, For, Html, listen, setQuery, signal, type PageCtx } from "../../../lean";
import { ic } from "../../components/icons";
import { bars } from "../../components/bars";
import { FEATURE } from "../../lib/features";
import { ago, clock } from "../../lib/when";
import { app, data, fmt, load, q, send, show, title } from "../../lib/site";

const LIST = "/api/admin/users", ONE = "/api/admin/user";
const SHOW: [id: string, label: string][] = [["all", "All"], ["odd", "Stand out"], ["banned", "Banned"], ["admin", "Administrators"]];
const STATE: Record<UserState, string> = { ok: "Fine", odd: "Stands out", banned: "Banned", admin: "Administrator" };
const DID: Record<string, string> = { "user-logout": "Logged out everywhere", "user-tokens": "Tokens revoked", "user-ban": "Banned", "user-unban": "Ban lifted" };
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
  const open = action(async (id: string) => { const url = `${ONE}?id=${q(id)}`; data.clear(url); const u = await load<AdminUserPage>(url); if (picked.peek() === id) one.value = u; });
  // the person slides in over the list from the right. A press on another row changes who it is, one beside it closes it
  let from: Element | null = null;
  const pick = (id: string | null) => {
    if (id === picked.peek()) return;
    if (id && !picked.peek()) from = document.activeElement;
    picked.value = id;
    sure.value = false;
    keep();
    if (id) { one.value = null; side.scrollTop = 0; side.focus({ preventScroll: true }); void open.run(id); }
    else if (side.contains(document.activeElement) && from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true });
  };
  listen(document, "keydown", (e) => { if (e.key === "Escape" && !e.defaultPrevented && picked.peek() && (document.activeElement === document.body || app.contains(document.activeElement))) pick(null); });
  listen(document, "click", (e) => { const at = e.composedPath(); if (picked.peek() && at.includes(app) && !at.includes(side) && !at.some((x) => x instanceof HTMLTableRowElement)) pick(null); });
  if (picked.peek()) await open.run(picked.peek()!);

  const every = signal(false);
  /** What one person did with each feature, next to what they may. */
  const Uses = ({ u }: { u: AdminUserPage }) => {
    const used = u.features.filter((f) => f.n > 0), limited = u.features.some((f) => f.limit !== null);
    return (
      <section class="adperf">
        <h3>Use of each feature</h3>
        {() => (every.value || used.length > 0) && <table>
          <thead><tr><th>Feature</th><th class="n">Today</th><th class="n">14 days</th></tr></thead>
          <tbody>{(every.value ? u.features : used).map((f) => (
            <tr class={{ full: !!f.limit && f.today >= f.limit }}><td>{FEATURE[f.id]}</td><td class="n">{f.limit === 0 ? "Closed" : f.limit ? `${fmt(f.today)} / ${fmt(f.limit)}` : fmt(f.today)}</td><td class="n">{fmt(f.n)}</td></tr>
          ))}</tbody>
        </table>}
        {!used.length && <p class="meta">Nothing used in 14 days</p>}
        {used.length < u.features.length && <button type="button" class="linkbtn" onClick={() => { every.value = !every.value; }}>{() => (every.value ? "Only what was used" : `Show all ${u.features.length}`)}</button>}
        <p class="meta">{u.state === "admin" ? "Administrators have no limits" : !limited ? "No feature has a limit" : u.inForce ? `The number after the slash is the limit a day. It starts again at ${clock(u.resets, u.resets)}` : "The number after the slash is the limit a day. Uses are only counted for now, nobody is stopped"}</p>
      </section>
    );
  };
  const act = action((what: "logout" | "tokens" | "ban" | "unban", id: string) => send<AdminUserPage>(`/api/admin/user-${what}`, { id }), {
    done: (u) => {
      data.clear();
      sure.value = false;
      one.value = u;
      list.value = { ...list.peek(), users: list.peek().users.map((x) => (x.id === u.id ? u : x)) };
    },
  });

  const person = (u: AdminUserPage | null, failed: string | null) => {
    if (!u) return !picked.peek() ? null : failed ? <p class="ferr" role="alert">{failed}</p> : <p class="meta">Loading</p>;
    const stopped = u.days.at(-1)?.limited ?? 0, times = u.usual ? Math.round(u.today / u.usual) : 0;
    const rows: [string, string][] = [
      ["Last used", u.last ? ago(u.last) : "Not yet"], ["Requests today", fmt(u.today)], ["Stopped by the limit", fmt(stopped)],
      ["Tokens", String(u.tokens)], ["Devices logged in", String(u.sessions)],
    ];
    return (
      <>
        <h2 translate="no">{u.email}</h2>
        <p class="meta">{`${waysOf(u)}, joined ${u.created.slice(0, 10)}`}</p>
        <dl class="adfacts">{rows.map(([k, v]) => <div><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {u.days.length > 0 && <figure class="adbars"><Html html={bars(lastDays(u))} /><figcaption class="meta">Requests a day</figcaption></figure>}
        <Uses u={u} />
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
        {u.log.length > 0 && <ul class="adlog">{u.log.map((l) => <li><span>{DID[l.what] ?? l.what}</span><span class="meta">{ago(l.at)}</span></li>)}</ul>}
      </>
    );
  };

  const side = (
    <aside class={() => (picked.value ? "adside on" : "adside")} inert={() => !picked.value} tabindex={-1} aria-label="Account">
      <button type="button" class="adsideX" aria-label="Close" title="Close" onClick={() => pick(null)}><Html html={ic("close")} /></button>
      <div class="adone">{() => person(one.value, open.error.value)}</div>
    </aside>
  ) as HTMLElement;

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
          <thead><tr><th>Address</th><th>Login</th><th>Joined</th><th>Last used</th><th class="n">Today</th><th class="n">Tokens</th><th>State</th></tr></thead>
          <tbody>
            <For each={() => rows.value} key={(u) => u.id}>
              {(u) => (
                <tr aria-selected={() => String(picked.value === u.value.id)} onClick={() => pick(u.value.id)}>
                  <td><button type="button" class="linkbtn" translate="no">{() => u.value.email}</button></td><td>{() => waysOf(u.value)}</td><td>{() => u.value.created.slice(0, 10)}</td>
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
    side,
  );
}
