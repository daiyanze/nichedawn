/** Real charges for an administrator's own account: counted, charged and stopped like anybody, to try what other people get. The switch is on /admin/pro, and while it is on a bar above every page says so. */
import { action } from "../../lean";
import { readUses } from "../lib/left";
import { me, over, readMe } from "../lib/me";
import { data, redraw, send } from "../lib/site";

/** What was read before belongs to the other way of counting; a page that says the day is used up is drawn again. */
const moved = async () => { data.clear(); await readMe(); await readUses(); if (over.peek()) redraw(); };
const turn = () => action((on: boolean) => send("/api/account/held", { on }), { done: moved });
const clear = () => action(() => send("/api/account/held-day"), { done: moved });

export function HeldBar() {
  const off = turn(), day = clear();
  return <>{() => me.value.user?.held && (
    <div class="heldbar" role="status">
      <span><b>Real charges are on</b> <span>Your account is counted, charged and stopped like any other</span></span>
      <span class="setacts"><button type="button" disabled={() => day.busy.value} onClick={() => day.run()}>Set today to 0</button><button type="button" disabled={() => off.busy.value} onClick={() => off.run(false)}>Turn off</button></span>
      {() => (off.error.value || day.error.value) && <p class="ferr" role="alert">{off.error.value || day.error.value}</p>}
    </div>
  )}</>;
}

/** The switch, on /admin/pro. */
export function HeldSwitch() {
  const go = turn(), set = (on: boolean) => { if (!!me.peek().user?.held !== on) void go.run(on); };
  return <>
    <h2>Real charges for your account</h2>
    <div class="adfind"><span class="adseg" role="group" aria-label="Real charges for your account">
      <button type="button" aria-pressed={() => String(!me.value.user?.held)} disabled={() => go.busy.value} onClick={() => set(false)}>Off</button>
      <button type="button" aria-pressed={() => String(!!me.value.user?.held)} disabled={() => go.busy.value} onClick={() => set(true)}>On</button>
    </span></div>
    <p class="adlimnote">{() => (me.value.user?.held ? "Your account has the limits of Pro while you have Pro or a free trial, and else only what is open to everybody. After them it spends your credits, and without any it is stopped, on the site, over the API and in AI apps. The admin pages stay open" : "Administrators have no limits and spend no credits. Turn this on to try what other people get. It changes only your account, at once, and your uses of today start at 0")}</p>
    {() => go.error.value && <p class="ferr" role="alert">{go.error.value}</p>}
  </>;
}
