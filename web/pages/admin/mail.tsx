/** /admin/mail: write to people with an account, from a template or not, see what they will get, send it and see who got it. ?id= is a sent one that is open. */
import { letter } from "../../../src/mail";
import { MAILING } from "../../../src/config";
import type { AdminMail, AdminMailing, AdminMailingPage, MailDraft, MailPerson, MailStep, MailTemplate } from "../../../src/me";
import { action, computed, effect, Html, onCleanup, onMount, setQuery, signal, toast, type PageCtx } from "../../../lean";
import { ic } from "../../components/icons";
import { ago } from "../../lib/when";
import { blank, choose, chooseNobody, chosen, draft, gapIn } from "../../lib/mailing";
import { me } from "../../lib/me";
import { data, fmt, load, q, send, show, title } from "../../lib/site";

const AT = "/api/admin/mail", NAMED = 6;
const people = (n: number) => `${fmt(n)} ${n === 1 ? "person" : "people"}`;

export default async function mailPage(ctx: PageCtx) {
  title("Mail");
  data.clear(AT);
  const page = signal(await load<AdminMail>(AT)), to = signal<MailPerson[]>([]);
  if (chosen.peek().size) {
    to.value = (await send<{ people: MailPerson[] }>(`${AT}-people`, { ids: [...chosen.peek()] })).people;
    // whoever deleted the account since is not chosen any more
    const there = new Set(to.peek().map((p) => p.id));
    if (there.size < chosen.peek().size) choose([...chosen.peek()].filter((id) => !there.has(id)), false);
  }
  const set = (part: Partial<MailDraft>) => { sure.value = false; sent.value = null; draft.value = { ...draft.peek(), ...part }; };
  const sure = signal(false), sent = signal<AdminMailing | null>(null);
  const getting = computed(() => (draft.value.must ? to.value : to.value.filter((p) => !p.off)));
  const ready = () => !!draft.value.subject.trim() && !!draft.value.body.trim();

  // ---- who
  const every = signal(false);
  const drop = (p: MailPerson) => { sure.value = false; choose([p.id], false); to.value = to.peek().filter((x) => x.id !== p.id); };
  const To = () => (
    <div class="mlto">
      {() => {
        const list = to.value, left = list.length - getting.value.length;
        if (!list.length) return <p><a class="btn" href="/admin/users">Choose people</a></p>;
        return (
          <>
            <ul class="mlnames">
              {(every.value ? list : list.slice(0, NAMED)).map((p) => <li class={{ off: p.off && !draft.value.must }}><span translate="no">{p.email}</span><button type="button" class="mlx" aria-label={`Leave out ${p.email}`} title="Leave out" onClick={() => drop(p)}><Html html={ic("close")} /></button></li>)}
              {list.length > NAMED && <li><button type="button" class="linkbtn" onClick={() => { every.value = !every.value; }}>{every.value ? "Show fewer" : `and ${fmt(list.length - NAMED)} more`}</button></li>}
            </ul>
            <p class="acts"><a class="btn" href="/admin/users">Change who gets it</a></p>
            {left > 0 && <p class="meta">{`${people(left)} turned these mails off and will not get it`}</p>}
          </>
        );
      }}
    </div>
  );

  // ---- templates
  const using = signal<MailTemplate | null>(null), naming = signal(false), dropping = signal(false);
  const same = () => !!using.value && using.value.subject === draft.value.subject && using.value.body === draft.value.body && using.value.lang === draft.value.lang;
  /** What is typed would be lost: nothing was typed yet, or it is still the template as it was. */
  const typed = () => { const d = draft.peek(), u = using.peek(); return !!(d.subject || d.body) && !(u && u.subject === d.subject && u.body === d.body); };
  const instead = signal<MailTemplate | null>(null);
  const subject = <input id="mlsubject" maxlength={MAILING.subject} value={draft.peek().subject} onInput={(e: Event) => set({ subject: (e.target as HTMLInputElement).value })} /> as HTMLInputElement;
  const body = <textarea id="mlbody" rows="14" maxlength={MAILING.body} aria-describedby="mlhow" onInput={(e: Event) => set({ body: (e.target as HTMLTextAreaElement).value })}></textarea> as HTMLTextAreaElement;
  body.value = draft.peek().body;
  const fill = (d: Partial<MailDraft>) => { set(d); subject.value = draft.peek().subject; body.value = draft.peek().body; };
  const use = (t: MailTemplate | null) => { using.value = t; naming.value = dropping.value = false; instead.value = null; fill(t ? { lang: t.lang, subject: t.subject, body: t.body } : { subject: "", body: "" }); };
  const save = action((name: string, id: string) => send<{ id: string; templates: MailTemplate[] }>(`${AT}-template`, { ...draft.peek(), id, name }), {
    done: (r) => { page.value = { ...page.peek(), templates: r.templates }; using.value = r.templates.find((t) => t.id === r.id) ?? null; naming.value = false; toast("Template saved"); },
  });
  const erase = action((id: string) => send<{ templates: MailTemplate[] }>(`${AT}-template-drop`, { id }), {
    done: (r) => { page.value = { ...page.peek(), templates: r.templates }; using.value = null; dropping.value = false; toast("Template deleted"); },
  });
  const Naming = () => {
    const box = <input aria-label="Name of the template" placeholder="Name of the template" required maxlength="60" /> as HTMLInputElement;
    onMount(() => box.focus());
    return <form class="mlline" onSubmit={(e: Event) => { e.preventDefault(); if (box.value.trim()) void save.run(box.value, ""); }}>{box}<button type="submit" class="primary" disabled={() => save.busy.value}>Save</button><button type="button" onClick={() => { naming.value = false; save.clear(); }}>Cancel</button></form>;
  };
  const Templates = () => (
    <>
      <div class="adseg mltpl" role="group" aria-label="Template">
        {() => page.value.templates.map((t) => <button type="button" lang={t.lang === "zh" ? "zh-Hans" : "en"} translate="no" aria-pressed={() => String(using.value?.id === t.id)} onClick={() => { if (using.peek()?.id === t.id && !typed()) return; if (typed()) instead.value = t; else use(t); }}>{t.name}</button>)}
      </div>
      {() => instead.value && <p class="mlline" role="alert"><span>This replaces what you wrote</span><button type="button" class="primary" onClick={() => use(instead.peek())}>Replace it</button><button type="button" onClick={() => { instead.value = null; }}>Keep mine</button></p>}
    </>
  );
  const Saving = () => (
    <>
      {() => {
        const u = using.value;
        if (naming.value) return <Naming />;
        if (dropping.value && u) return <p class="mlline"><span>Delete this template?</span><button type="button" class="danger" disabled={() => erase.busy.value} onClick={() => erase.run(u.id)}>Yes, delete it</button><button type="button" onClick={() => { dropping.value = false; }}>Keep it</button></p>;
        return (
          <p class="mlline">
            {u && <button type="button" disabled={() => same() || !ready() || save.busy.value} onClick={() => save.run(u.name, u.id)}>Update the template</button>}
            <button type="button" disabled={() => !ready()} onClick={() => { naming.value = true; }}>Save as a new template</button>
            {u && <button type="button" class="linkbtn" onClick={() => { dropping.value = true; }}>Delete the template</button>}
          </p>
        );
      }}
      {() => (save.error.value ?? erase.error.value) && <p class="ferr" role="alert">{save.error.value ?? erase.error.value}</p>}
    </>
  );

  // ---- what they will get: the first of them by name, or whoever is writing
  const frame = <iframe class="mlview" title="Preview" sandbox=""></iframe> as HTMLIFrameElement, line = signal("");
  let timer = 0;
  effect(() => {
    const d = draft.value, first = getting.value[0] ?? me.peek().user ?? { name: "", email: "" };
    clearTimeout(timer);
    // typing draws it once it pauses
    timer = window.setTimeout(() => {
      const m = letter(d, first, d.must ? null : { page: "#", press: "#" });
      line.value = m.subject;
      frame.srcdoc = m.html;
    }, frame.srcdoc ? 250 : 0);
  });
  onCleanup(() => clearTimeout(timer));

  // ---- sending. The key names this mail: pressing again after a lost answer goes on with the same one
  let key = "", keyOf = "", here = true;
  onCleanup(() => { here = false; });
  const put = (m: AdminMailing) => { const l = page.peek().mailings; page.value = { ...page.peek(), mailings: l.some((x) => x.id === m.id) ? l.map((x) => (x.id === m.id ? m : x)) : [m, ...l] }; };
  const now = signal<AdminMailing | null>(null);
  /** Asks for one step after another until nobody waits. */
  const go = async (m: AdminMailing) => {
    for (let last = Infinity; m.wait && here; ) {
      now.value = m;
      const r = await send<MailStep>(`${AT}-go`, { id: m.id });
      page.value = { ...page.peek(), room: Math.max(0, page.peek().room - (r.mailing.sent - m.sent)) };
      put(m = r.mailing);
      if (r.error) { now.value = null; throw new Error(r.error); }
      // another tab is sending the rest
      if (m.wait >= last) break;
      last = m.wait;
    }
    now.value = null;
    return m;
  };
  const start = action(async () => {
    const what = { ...draft.peek(), ids: getting.peek().map((p) => p.id) }, is = JSON.stringify(what);
    if (is !== keyOf) { keyOf = is; key = crypto.randomUUID(); }
    const { mailing } = await send<MailStep>(`${AT}-send`, { ...what, key });
    put(mailing);
    // written down: from here on it goes on from the list below, and a new one can be written
    sure.value = false;
    chooseNobody(); to.value = []; using.value = null; draft.value = blank(); subject.value = body.value = "";
    return go(mailing);
  }, { done: (m) => { now.value = null; sent.value = m; }, failed: () => { now.value = null; } });
  const resume = action(async (m: AdminMailing, retry: boolean) => go(retry ? (await send<MailStep>(`${AT}-retry`, { id: m.id })).mailing : m), { done: (m) => { sent.value = m; if (open.peek()?.id === m.id) void look.run(m.id); }, failed: () => { now.value = null; } });
  const test = action(() => send<{ to: string[] }>(`${AT}-test`, draft.peek()), { done: (r) => toast(`Test sent to ${r.to.join(", ")}`) });
  const busy = () => start.busy.value || resume.busy.value;
  const Send = () => (
    <div class="mlsend">
      {() => {
        const n = getting.value.length, gap = gapIn(`${draft.value.subject}\n${draft.value.body}`);
        if (sure.value) return (
          <>
            {gap && <p><span class="chipst u-odd"><i></i>The template still has a gap to fill in:</span> <b translate="no">{gap}</b></p>}
            {n > page.value.room && <p class="meta">{`${fmt(page.value.room)} of them today: ${fmt(page.value.perDay)} mails go out in 24 hours, the rest is kept for login codes. Go on with the others tomorrow`}</p>}
            <p class="mlline"><span>{`It goes out at once and cannot be called back. Send it to ${people(n)}?`}</span><button type="button" class="primary" disabled={busy} onClick={() => start.run()}>Yes, send it</button><button type="button" disabled={busy} onClick={() => { sure.value = false; }}>Cancel</button></p>
          </>
        );
        return (
          <p class="mlline">
            <button type="button" class="primary" disabled={() => !n || n > page.value.most || !ready() || busy()} onClick={() => { sure.value = true; }}>{n ? `Send to ${people(n)}` : "Send"}</button>
            {page.value.testTo.length > 0 && <button type="button" disabled={() => !ready() || test.busy.value} onClick={() => test.run()}>Send me a test</button>}
          </p>
        );
      }}
      {() => getting.value.length > page.value.most && <p class="ferr" role="alert">{`One mail goes to ${fmt(page.value.most)} people at most.`}</p>}
      <p role="status">{() => (now.value ? `Sending, ${fmt(now.value.wait)} left. Keep this page open` : sent.value ? (sent.value.wait ? "" : `Sent to ${people(sent.value.sent)}`) : "")}</p>
      {() => (start.error.value ?? resume.error.value ?? test.error.value) && <p class="ferr" role="alert">{start.error.value ?? resume.error.value ?? test.error.value}</p>}
    </div>
  );

  // ---- the ones sent
  const open = signal<AdminMailingPage | null>(null);
  const look = action(async (id: string) => { const url = `${AT}-one?id=${q(id)}`; data.clear(url); return load<AdminMailingPage>(url); }, { done: (m) => { open.value = m; } });
  const pick = (id: string | null) => { setQuery({ id: id ?? "" }); if (id) void look.run(id); else open.value = null; };
  if (ctx.query.get("id")) await look.run(ctx.query.get("id")!);
  const WHY = { failed: "Not sent", unsure: "Cut off half way, it may have gone out", off: "Turned these mails off" } as const;
  const One = ({ m }: { m: AdminMailingPage }) => (
    <div class="mlone">
      <blockquote class="adquote" translate="no">{m.body}</blockquote>
      {m.missed.length > 0 && <table><thead><tr><th>Address</th><th>Why they did not get it</th></tr></thead><tbody>{m.missed.map((x) => <tr><td translate="no">{x.email}</td><td><span>{WHY[x.state]}</span>{x.error && <> <span class="meta" translate="no">{x.error}</span></>}</td></tr>)}</tbody></table>}
      <p class="acts">
        {m.failed > 0 && <button type="button" disabled={busy} onClick={() => resume.run(m, true)}>Try the failed ones again</button>}
        <button type="button" onClick={() => { using.value = null; fill({ lang: m.lang, subject: m.subject, body: m.body, must: m.must }); subject.scrollIntoView({ block: "center" }); subject.focus({ preventScroll: true }); }}>Write one like it</button>
      </p>
    </div>
  );
  const Sent = () => (
    <section class="adsec mlsent">
      <h2>Sent mails</h2>
      {() => (page.value.mailings.length ? (
        <div class="adlist"><table>
          <thead><tr><th>Subject</th><th>When</th><th class="n">Reached</th><th>State</th></tr></thead>
          <tbody>{page.value.mailings.map((m) => (
            <>
              <tr aria-selected={() => String(open.value?.id === m.id)}>
                <td><button type="button" class="linkbtn" translate="no" aria-expanded={() => String(open.value?.id === m.id)} onClick={() => pick(open.peek()?.id === m.id ? null : m.id)}>{m.subject}</button></td>
                <td>{ago(m.at)}</td><td class="n">{fmt(m.sent)}</td>
                <td>{m.wait
                  ? <><span class="chipst u-odd"><i></i>{`${fmt(m.wait)} still to send`}</span> <button type="button" disabled={busy} onClick={() => resume.run(m, false)}>Go on</button></>
                  : m.failed + m.unsure ? <span class="chipst u-odd"><i></i>{`${fmt(m.failed + m.unsure)} not reached`}</span> : <span>Done</span>}</td>
              </tr>
              {() => open.value?.id === m.id && <tr class="mlopen"><td colspan="4"><One m={open.value} /></td></tr>}
            </>
          ))}</tbody>
        </table></div>
      ) : <p class="meta">Nothing was sent yet</p>)}
      {() => look.error.value && <p class="ferr" role="alert">{look.error.value}</p>}
    </section>
  );

  show(
    <div class="phead"><h1>Mail</h1><span class="meta">For news about the service and accounts, not for advertising</span></div>,
    <div class="mlgrid">
      <div class="mlform">
        <h2>To</h2><To />
        <h2>Template</h2><Templates />
        <label for="mlsubject">Subject</label>{subject}
        <label for="mlbody">Text</label>{body}
        <p class="meta" id="mlhow">{"{name} becomes the person's name. An empty line begins a paragraph, # a heading, - a list. **bold** and [words](https://address) work too"}</p>
        <Saving />
        <h2>Language of the frame</h2>
        <span class="adseg" role="group" aria-label="Language of the frame">{(["en", "zh"] as const).map((l) => <button type="button" translate="no" aria-pressed={() => String(draft.value.lang === l)} onClick={() => set({ lang: l })}>{l === "en" ? "English" : "中文"}</button>)}</span>
        <label class="adcheck"><input type="checkbox" checked={() => draft.value.must} onChange={(e: Event) => set({ must: (e.target as HTMLInputElement).checked })} /><span>Everybody has to get it<span class="meta">Also those who turned these mails off, and without the link to do so. Only for their account, security or the terms</span></span></label>
        <Send />
      </div>
      <div class="mlside"><h2>Preview</h2><p class="mlsubj" translate="no">{() => line.value || "\u00a0"}</p>{frame}</div>
    </div>,
    <Sent />,
  );
}
