/** /admin/mail/edit: one mail being written. It is saved as it is typed. ?id= is the draft, ?from= the template it begins with, ?like= a sent one. */
import type { AdminMail, AdminMailingPage, MailDraft, MailPerson, MailStep, Tongue } from "../../../../src/me";
import { action, computed, dropdown, Html, onCleanup, onMount, popover, setQuery, signal, toast, type PageCtx } from "../../../../lean";
import { Compose, lacks, TONGUES, written } from "../../../components/compose";
import { ic } from "../../../components/icons";
import { begun, chosen, choosingFor, gapIn, saved, savingNow, setChosen } from "../../../lib/mailing";
import { me } from "../../../lib/me";
import { data, fmt, go, load, q, send, show, title } from "../../../lib/site";

const AT = "/api/admin/mail", NAMED = matchMedia("(max-width: 720px)").matches ? 2 : 4, PAUSE = 700;
const people = (n: number) => `${fmt(n)} ${n === 1 ? "person" : "people"}`;

export default async function mailEditPage(ctx: PageCtx) {
  title("Mail");
  await saved();
  data.clear(AT);
  const page = await load<AdminMail>(AT), read = async (id: string) => { const u = `${AT}-one?id=${q(id)}`; data.clear(u); return load<AdminMailingPage>(u); };
  const had = ctx.query.get("id"), like = ctx.query.get("like"), from = page.templates.find((t) => t.id === ctx.query.get("from"));
  // a new one has its id in the address from its first save on; until then nothing of it exists
  const old = had && page.mailings.some((m) => m.id === had) ? await read(had) : null, id = had ?? crypto.randomUUID();
  if (old && !old.draft) return go(`/admin/mail/sent?id=${old.id}`);
  const start = old ?? (like ? await read(like) : from);
  const text = signal<MailDraft>({ en: start?.en ?? { subject: "", body: "" }, zh: start?.zh ?? { subject: "", body: "" }, must: start && "must" in start ? start.must : false });
  const to = signal<MailPerson[]>(old?.people ?? []);

  // ---- saving: once the typing pauses, and when the page is left
  let dirty = !old && !!start, over = false, timer = 0;
  const state = signal<"" | "Saving" | "Saved">(old ? "Saved" : "");
  const what = () => ({ id, ...text.peek(), ids: to.peek().map((p) => p.id) });
  const save = action(async () => {
    while (dirty && !over) { dirty = false; state.value = "Saving"; await savingNow(send(`${AT}-save`, what())); }
  }, { done: () => { state.value = "Saved"; if (!over && !had) setQuery({ id, from: "", like: "" }); }, failed: () => { dirty = true; state.value = ""; } });
  const touch = () => { dirty = true; sure.value = false; clearTimeout(timer); timer = window.setTimeout(() => void save.run(), PAUSE); };
  const leave = () => { clearTimeout(timer); if (dirty && !over) { dirty = false; void savingNow(send(`${AT}-save`, what())).catch(() => {}); } };
  onCleanup(leave);
  const set = (part: Partial<MailDraft>) => { text.value = { ...text.peek(), ...part }; touch(); };

  // back from the People page with whoever was chosen there for this mail
  if (choosingFor.peek() === id || (chosen.peek().size && !old && !choosingFor.peek())) {
    to.value = (await send<{ people: MailPerson[] }>(`${AT}-people`, { ids: [...chosen.peek()] })).people;
    setChosen([], null);
    dirty = true;
  }

  // ---- who
  const every = signal(false), getting = computed(() => (text.value.must ? to.value : to.value.filter((p) => !p.off)));
  const pickPeople = async () => { clearTimeout(timer); setChosen(to.peek().map((p) => p.id), id); dirty = true; leave(); setQuery({ id, from: "", like: "" }); go("/admin/users"); };
  const To = () => (
    <div class="mlrow">
      <span class="mllabel" id="mlto">To</span>
      <div class="mlto" role="group" aria-labelledby="mlto">
        {() => {
          const list = to.value;
          return (
            <>
              {(every.value ? list : list.slice(0, NAMED)).map((p) => (
                <span class={{ mlwho: true, off: p.off && !text.value.must }}><span translate="no">{p.email}</span><button type="button" class="mlx" aria-label={`Leave out ${p.email}`} title="Leave out" onClick={() => { to.value = to.peek().filter((x) => x.id !== p.id); touch(); }}><Html html={ic("close")} /></button></span>
              ))}
              {list.length > NAMED && <button type="button" class="mlquiet" onClick={() => { every.value = !every.value; }}>{every.value ? "Show fewer" : `and ${fmt(list.length - NAMED)} more`}</button>}
              <button type="button" class="mlquiet" onClick={pickPeople}><Html html={ic("plus")} />{list.length ? "Add or change" : "Choose people"}</button>
            </>
          );
        }}
        {() => { const off = to.value.length - getting.value.length; return off > 0 && <p class="meta">{`${people(off)} turned these mails off and will not get it`}</p>; }}
      </div>
    </div>
  );

  /** How many read each language; nobody's is known before their next visit, and until then it counts as English. */
  const reading = computed(() => { const n = { en: 0, zh: 0 }; for (const p of getting.value) n[p.lang ?? "en"]++; return n; });
  /** The language that is not written although some of them read it. */
  const lacking = computed(() => { const l = TONGUES.map(([x]) => x).find((x) => !written(text.value[x])), other = l === "en" ? "zh" : "en"; return l && reading.value[l] && written(text.value[other]) ? l : null; });
  const Note = () => { const n = getting.value.filter((p) => !p.lang).length; return n ? <span class="meta">{`${people(n)} with no language yet get English`}</span> : null; };

  // ---- the two small menus
  const useTemplate = (t: AdminMail["templates"][number]) => {
    const before = text.peek();
    set({ en: t.en, zh: t.zh });
    if (written(before.en) || written(before.zh)) replaced.value = before;
  };
  const replaced = signal<MailDraft | null>(null);
  const templateButton = <button type="button" class="mlquiet">Template<Html html={ic("down")} /></button> as HTMLButtonElement;
  const templateMenu = <div class="ddmenu" translate="no">{page.templates.map((t) => <button type="button" onClick={() => { menu.close(true); useTemplate(t); }}>{t.name}</button>)}</div> as HTMLElement;
  const menu = dropdown({ button: templateButton, panel: templateMenu });
  const moreButton = <button type="button" class="mlquiet">Options<Html html={ic("down")} /></button> as HTMLButtonElement;
  const naming = signal(false), name = <input aria-label="Name of the template" placeholder="Name of the template" maxlength="60" required /> as HTMLInputElement;
  const keep = action(() => send(`${AT}-template`, { ...text.peek(), id: "", name: name.value }), { done: () => { naming.value = false; more.close(true); toast("Template saved"); } });
  const erase = action(() => { over = true; clearTimeout(timer); return send(`${AT}-drop`, { id }); }, { done: () => { data.clear(); go("/admin/mail"); }, failed: () => { over = false; } });
  const dropping = signal(false);
  const morePanel = (
    <div class="mlpanel">
      <label class="adcheck"><input type="checkbox" checked={() => text.value.must} onChange={(e: Event) => set({ must: (e.target as HTMLInputElement).checked })} /><span>Everybody has to get it<span class="meta">Also people who turned these mails off. Only for their account, security or the terms</span></span></label>
      <hr />
      {() => (naming.value
        ? <form class="mlline" onSubmit={(e: Event) => { e.preventDefault(); if (name.value.trim()) void keep.run(); }}>{name}<button type="submit" class="primary" disabled={() => keep.busy.value}>Save</button></form>
        : <button type="button" class="mlquiet" disabled={() => !!lacks(text.value)} onClick={() => { naming.value = true; name.focus(); }}>Save as a new template</button>)}
      {() => keep.error.value && <p class="ferr" role="alert">{keep.error.value}</p>}
      {() => (state.value === "Saved" ? dropping.value
        ? <p class="mlline"><button type="button" class="danger" disabled={() => erase.busy.value} onClick={() => erase.run()}>Yes, delete it</button><button type="button" onClick={() => { dropping.value = false; }}>Keep it</button></p>
        : <button type="button" class="mlquiet plainred" onClick={() => { dropping.value = true; }}>Delete the draft</button> : null)}
      {() => erase.error.value && <p class="ferr" role="alert">{erase.error.value}</p>}
    </div>
  ) as HTMLElement;
  const more = popover({ button: moreButton, panel: morePanel, onOpen: () => morePanel.querySelector("button")!.focus(), onClose: () => { naming.value = dropping.value = false; } });

  // ---- sending: written down here, and carried out on the page of the sent mail
  const sure = signal(false);
  const start_ = action(async () => {
    over = true;
    clearTimeout(timer);
    return send<MailStep>(`${AT}-send`, { ...what(), ids: getting.peek().map((p) => p.id) });
  }, { done: () => { begun.id = id; data.clear(); go(`/admin/mail/sent?id=${id}`); }, failed: () => { over = false; } });
  const test = action(() => send<{ to: string[] }>(`${AT}-test`, text.peek()), { done: (r) => toast(`Test sent to ${r.to.join(", ")}`) });
  /** What is still missing, said when Send is pressed. */
  const missing = signal<string | null>(null);
  const ask = () => {
    const n = getting.peek().length, d = text.peek();
    missing.value = !n ? "Choose who gets it first" : n > page.most ? `One mail goes to ${fmt(page.most)} people at most.` : lacks(d);
    if (!missing.peek()) sure.value = true;
  };
  const Bar = () => (
    <div class="mlsend">
      {() => {
        const n = getting.value.length, gap = gapIn(TONGUES.filter(([l]) => reading.value[l] || lacking.value).map(([l]) => `${text.value[l].subject}\n${text.value[l].body}`).join("\n"));
        if (!sure.value) return <p class="mlline"><button type="button" class="primary" onClick={ask}>{n ? `Send to ${people(n)}` : "Send"}</button>{page.testTo.length > 0 && <button type="button" disabled={() => test.busy.value} onClick={() => test.run()}>Send me a test</button>}</p>;
        return (
          <>
            {gap && <p><span class="chipst u-odd"><i></i>The template still has a gap to fill in:</span> <b translate="no">{gap}</b></p>}
            {lacking.value && <p><span class="chipst u-odd"><i></i>{lacking.value === "zh" ? `${people(reading.value.zh)} read Chinese and get the English version` : `${people(reading.value.en)} read English and get the Chinese version`}</span></p>}
            {n > page.room && <p class="meta">{`${fmt(page.room)} of them today: ${fmt(page.perDay)} mails go out in 24 hours, the rest is kept for login codes. Go on with the others tomorrow`}</p>}
            <p class="mlline"><span>{`It goes out at once and cannot be called back. Send it to ${people(n)}?`}</span><button type="button" class="primary" disabled={() => start_.busy.value} onClick={() => start_.run()}>Yes, send it</button><button type="button" disabled={() => start_.busy.value} onClick={() => { sure.value = false; }}>Cancel</button></p>
          </>
        );
      }}
      {() => { const why = (missing.value && (text.value, to.value, missing.value)) || start_.error.value || test.error.value || save.error.value; return why && <p class="ferr" role="alert">{why}</p>; }}
    </div>
  );
  const changed = (part: Partial<MailDraft>) => { missing.value = null; replaced.value = null; set(part); };

  show(
    <div class="mlpage">
      <div class="mlhead"><a class="mlback" href="/admin/mail"><Html html={ic("left")} />Mail</a><span class="meta" role="status">{() => state.value}</span></div>
      <Compose text={text as never} change={changed} n={() => reading.value} note={Note} to={(l: Tongue) => getting.value.find((p) => (p.lang ?? "en") === l) ?? me.peek().user ?? { name: "", email: "" }} must={() => text.value.must} rows={<To />}
        tools={<><span class="dd">{templateButton}{templateMenu}</span><span class="dd">{moreButton}{morePanel}</span></>} />
      {() => replaced.value && <p class="mlline mlundo" role="status"><span>The template replaced what was written</span><button type="button" onClick={() => { const b = replaced.peek()!; replaced.value = null; set(b); }}>Undo</button></p>}
      <Bar />
    </div>,
  );
  onMount(() => { if (dirty) touch(); });
}
