/** The weekly mail on /admin/mail (src/weeklymail.ts): what it still needs before it goes out, who it is from, and a sample to the administrator. */
import type { AdminWeekly } from "../../src/me";
import { action, handleSubmit, signal, toast } from "../../lean";
import { fmt, send } from "../lib/site";

const AT = "/api/admin/mail-weekly";

export const WeeklyPart = ({ page }: { page: AdminWeekly }) => {
  const p = signal(page), clears = [AT];
  const save = action((v: { name: string; address: string }) => send<AdminWeekly>(`${AT}-sender`, v, { clears }), { done: (x) => { p.value = x; toast("Saved"); } });
  const sample = action(() => send<{ to: string; own: boolean }>(`${AT}-sample`), { done: (r) => toast(r.own ? "Sent, with what changed on your own list" : "Sent, with made-up changes: nothing changed on your own list") });
  const Needs = ({ ok, name, how }: { ok: () => boolean; name: string; how: string }) => (
    <div class="setrow"><span><span>{name}</span>{() => !ok() && <small>{how}</small>}</span>{() => (ok() ? <span class="meta">Ready</span> : <span class="chipst u-odd"><i></i>Missing</span>)}</div>
  );
  return (
    <div class="setpage">
      <section class="set">
        <div class="setname"><h2>State</h2><p>It goes out on Mondays after the scan once all three are ready</p></div>
        <div>
          <Needs ok={() => p.value.running} name="The feature is started" how="Start Weekly mail under Access and limits" />
          <Needs ok={() => !!p.value.sender} name="A sender with a postal address" how="Fill it in below" />
          <Needs ok={() => p.value.key} name="The key of Resend" how="Put it in the environment production on GitHub as RESEND_KEY, then update the site" />
          <div class="setrow"><span>People who turned it on</span><span>{() => fmt(p.value.on)}</span></div>
          <div class="setrow"><span>Sent in the last 7 days</span><span>{() => fmt(p.value.sent)}</span></div>
          {() => p.value.failed > 0 && <div class="setrow"><span>Did not go out</span><span class="chipst u-odd"><i></i>{fmt(p.value.failed)}</span></div>}
        </div>
      </section>
      <section class="set">
        <div class="setname"><h2>Sender</h2><p>Japanese law asks for your real or registered name and an address in every mail. Everybody who gets the mail sees both. A post office box is not accepted</p></div>
        <form class="wksend" ref={(f: HTMLFormElement) => handleSubmit(f, (v) => save.run({ name: String(v.name), address: String(v.address) }))}>
          <label>Name<input name="name" maxlength="100" autocomplete="off" value={page.sender?.name ?? ""} /></label>
          <label>Postal address<input name="address" maxlength="200" autocomplete="off" value={page.sender?.address ?? ""} /></label>
          <button type="submit" disabled={() => save.busy.value}>Save</button>
          {() => save.error.value && <p class="ferr" role="alert">{save.error.value}</p>}
        </form>
      </section>
      <section class="set">
        <div class="setname"><h2>Sample</h2><p>{() => (p.value.key ? "Goes through Resend, like the real mail: when it arrives, the key and the domain work" : "Goes through Cloudflare until the key of Resend is there")}</p></div>
        <div>
          <div class="setrow"><span><span translate="no">{page.email}</span><small>Two mails, in English and in Chinese. Nobody else gets them</small></span><button type="button" class="primary" disabled={() => sample.busy.value} onClick={() => sample.run()}>Send me a sample</button></div>
          {() => sample.error.value && <p class="ferr" role="alert">{sample.error.value}</p>}
        </div>
      </section>
    </div>
  );
};
