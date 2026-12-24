/** The scheduled mail on /admin/mail (src/weeklymail.ts): what it still needs before it goes out, who it is from, and a sample to the administrator. */
import type { AdminWeekly } from "../../src/me";
import { action, handleSubmit, signal, toast } from "../../lean";
import { fmt, send } from "../lib/site";

const AT = "/api/admin/mail-weekly", at = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

export const WeeklyPart = ({ page }: { page: AdminWeekly }) => {
  const p = signal(page), clears = [AT];
  const save = action((v: { name: string; address: string }) => send<AdminWeekly>(`${AT}-sender`, v, { clears }), { done: (x) => { p.value = x; toast("Saved"); } });
  const sample = action(() => send<{ to: string; own: boolean }>(`${AT}-sample`), { done: (r) => toast(r.own ? "Sent, with what changed on your own list" : "Sent, with made-up changes: nothing changed on your own list") });
  const now = action(() => send<{ due: number; sent: number; page: AdminWeekly }>(`${AT}-now`, {}, { clears }), { done: (r) => { p.value = r.page; toast(`Sent to ${r.sent} of ${r.due} people`); } });
  const plan = action((v: { every: number; first: string; hour: number }) => send<AdminWeekly>(`${AT}-plan`, v, { clears }), { done: (x) => { p.value = x; toast("Saved"); } });
  const Needs = ({ ok, name, how }: { ok: () => boolean; name: string; how: string }) => (
    <div class="setrow"><span><span>{name}</span>{() => !ok() && <small>{how}</small>}</span>{() => (ok() ? <span class="meta">Ready</span> : <span class="chipst u-odd"><i></i>Missing</span>)}</div>
  );
  return (
    <div class="setpage">
      <section class="set">
        <div class="setname"><h2>State</h2><p>It goes out once all three are ready. What changed since the last mail is in the next, and nobody gets one when nothing changed</p></div>
        <div>
          <Needs ok={() => p.value.running} name="The feature is started" how="Start Scheduled mail under Access and limits" />
          <Needs ok={() => !!p.value.sender} name="A sender with a postal address" how="Fill it in below" />
          {page.trial ? <div class="setrow"><span><span>The key of Resend</span><small>Mail goes through Cloudflare here, to administrators only</small></span><span class="meta">Not needed on staging</span></div> : <Needs ok={() => p.value.key} name="The key of Resend" how="Put it in the environment production on GitHub as RESEND_KEY, then update the site" />}
          <div class="setrow"><span>Next mail</span><span>{() => `${p.value.plan.first} ${at(p.value.plan.hour)}`}</span></div>
          <div class="setrow"><span>People who turned it on</span><span>{() => fmt(p.value.on)}</span></div>
          {() => p.value.wait > 0 && <div class="setrow"><span>Still to get the latest one</span><span>{fmt(p.value.wait)}</span></div>}
          <div class="setrow"><span>Sent in the last 7 days</span><span>{() => fmt(p.value.sent)}</span></div>
          {() => p.value.failed > 0 && <div class="setrow"><span>Did not go out</span><span class="chipst u-odd"><i></i>{fmt(p.value.failed)}</span></div>}
        </div>
      </section>
      <section class="set">
        <div class="setname"><h2>Schedule</h2><p>{() => `Up to ${p.value.perDay} people get it a day, over ${p.value.room / p.value.perDay} days at most, so one mail reaches ${fmt(p.value.room)}`}</p></div>
        <form class="wksend" ref={(f: HTMLFormElement) => handleSubmit(f, (v) => plan.run({ every: Number(v.every), first: String(v.first), hour: Number(v.hour) }))}>
          <label>Days between two mails<input name="every" type="number" min="1" max={page.most} step="1" inputmode="numeric" required value={String(page.plan.every)} /></label>
          <label>Day of the next one<input name="first" type="date" min={page.today} required value={page.plan.first} /></label>
          <div class="wkhour"><label for="wkhour">Time, in Tokyo</label><select id="wkhour" name="hour">{Array.from({ length: 24 }, (_, h) => <option value={String(h)} selected={h === page.plan.hour}>{at(h)}</option>)}</select></div>
          <button type="submit" disabled={() => plan.busy.value}>Save</button>
          {() => p.value.on > p.value.room && <p class="ferr">More people turned it on than one mail reaches in time. The rest get theirs with the next one</p>}
          {() => p.value.slower > 0 && <p class="meta">{`${fmt(p.value.slower)} turned it on when it came less often, and keep that`}</p>}
          {() => plan.error.value && <p class="ferr" role="alert">{plan.error.value}</p>}
        </form>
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
        <div class="setname"><h2>Sample</h2><p>{() => (p.value.key ? "Goes through Resend, like the real mail: when it arrives, the key and the domain work" : page.trial ? "Goes through Cloudflare" : "Goes through Cloudflare until the key of Resend is there")}</p></div>
        <div>
          <div class="setrow"><span><span translate="no">{page.email}</span><small>Two mails, in English and in Chinese. Nobody else gets them</small></span><button type="button" class="primary" disabled={() => sample.busy.value} onClick={() => sample.run()}>Send me a sample</button></div>
          {page.trial && <div class="setrow"><span><span>The scheduled mail itself, now</span><small>On staging only. As if the day and the hour had come and the last mail were one interval ago. Who follows nothing that changed gets none, and only administrators can get one</small></span><button type="button" disabled={() => now.busy.value} onClick={() => now.run()}>Send it now</button></div>}
          {() => now.error.value && <p class="ferr" role="alert">{now.error.value}</p>}
          {() => sample.error.value && <p class="ferr" role="alert">{sample.error.value}</p>}
        </div>
      </section>
    </div>
  );
};
