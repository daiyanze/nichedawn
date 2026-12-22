/** /admin/mail/sent?id=: one mail that was sent, or is going out: whom it reached, whom it did not, and what it said. */
import type { AdminMailing, AdminMailingPage, MailStep, Tongue } from "../../../../src/me";
import { action, Html, onCleanup, onMount, signal, type PageCtx } from "../../../../lean";
import { MailView, subjectOf, TongueSwitch, written } from "../../../components/compose";
import { ic } from "../../../components/icons";
import { begun } from "../../../lib/mailing";
import { ago } from "../../../lib/when";
import { lang } from "../../../shell/i18n";
import { data, fmt, go, load, q, send, show, title } from "../../../lib/site";

const AT = "/api/admin/mail";
const WHY = { failed: "Not sent", unsure: "Cut off half way, it may have gone out", off: "Turned these mails off" } as const;
const people = (n: number) => `${fmt(n)} ${n === 1 ? "person" : "people"}`;

export default async function mailSentPage(ctx: PageCtx) {
  title("Mail");
  const id = ctx.query.get("id") ?? "", url = `${AT}-one?id=${q(id)}`;
  const read = () => { data.clear(url); return load<AdminMailingPage>(url); };
  const page = signal(await read());
  if (page.peek().draft) return go(`/admin/mail/edit?id=${id}`);
  const all = page.peek(), two = written(all.en) && written(all.zh), on = signal<Tongue>(two ? lang : written(all.zh) ? "zh" : "en");
  let here = true;
  onCleanup(() => { here = false; });
  const put = (m: AdminMailing) => { page.value = { ...page.peek(), ...m }; };
  /** Asks for one step after another until nobody waits. */
  const run = action(async (retry: boolean) => {
    if (retry) put((await send<MailStep>(`${AT}-retry`, { id })).mailing);
    for (let last = Infinity; page.peek().wait && page.peek().wait < last && here; ) {
      last = page.peek().wait;
      const r = await send<MailStep>(`${AT}-go`, { id });
      put(r.mailing);
      if (r.error) throw new Error(r.error);
    }
    if (here) page.value = await read();
  });

  show(
    <div class="mlpage">
      <div class="mlhead"><a class="mlback" href="/admin/mail"><Html html={ic("left")} />Mail</a><a class="btn" href={`/admin/mail/edit?like=${q(id)}`}>Write one like it</a></div>
      <h1 class="mltitle" translate="no">{() => page.peek()[on.value].subject || subjectOf(page.peek())}</h1>
      <p class="meta" role="status">{() => { const m = page.value; return run.busy.value ? `Sending, ${fmt(m.wait)} left. Keep this page open` : `Sent to ${people(m.sent)} ${ago(m.at)}`; }}</p>
      {() => {
        const m = page.value;
        if (run.busy.value) return <progress class="mlgo" max={m.to} value={m.to - m.wait} aria-label="Sending"></progress>;
        return (m.wait > 0 || m.failed > 0) && (
          <p class="mlline">
            {m.wait > 0 && <><span class="chipst u-odd"><i></i>{`${fmt(m.wait)} still to send`}</span><button type="button" class="primary" onClick={() => run.run(false)}>Go on</button></>}
            {!m.wait && m.failed > 0 && <><span class="chipst u-odd"><i></i>{`${fmt(m.failed)} not reached`}</span><button type="button" onClick={() => run.run(true)}>Try the failed ones again</button></>}
          </p>
        );
      }}
      {() => run.error.value && <p class="ferr" role="alert">{run.error.value}</p>}
      <div class="mlsheet mlread">{two && <div class="mlbar"><TongueSwitch on={on} /></div>}<MailView of={() => { const m = page.peek(); return { l: { lang: on.value, ...m[on.value] }, to: { name: "{name}", email: "" }, must: m.must }; }} /></div>
      {() => page.value.missed.length > 0 && (
        <section class="adsec"><h2>Who did not get it</h2><div class="adlist"><table><tbody>{page.value.missed.map((x) => <tr><td translate="no">{x.email}</td><td><span>{WHY[x.state]}</span>{x.error && <> <span class="meta" translate="no">{x.error}</span></>}</td></tr>)}</tbody></table></div></section>
      )}
    </div>,
  );
  // sent a moment ago from its own page: the sending begins here
  onMount(() => { if (begun.id === id) { begun.id = ""; void run.run(false); } });
}
