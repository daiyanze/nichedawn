/** /admin/mail/template: one template. ?id= is the one that is open; without it, a new one. Unlike a mail it changes only when Save is pressed. */
import type { AdminMail, MailTemplate } from "../../../../src/me";
import { action, computed, Html, listen, onCleanup, signal, toast, type PageCtx } from "../../../../lean";
import { Compose, lacks } from "../../../components/compose";
import { ic } from "../../../components/icons";
import { me } from "../../../lib/me";
import { data, go, load, send, show, title } from "../../../lib/site";

const AT = "/api/admin/mail";
type Text = Omit<MailTemplate, "id" | "at">;
/** What was typed and not saved when a page was left, by the id of its template ("" for a new one). Kept by the tab: the next page can be loaded whole (lib/update.ts). */
const KEY = "templates";
const left = new Map<string, Text>((() => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? "[]") as [string, Text][]; } catch { return []; } })());
const keep = () => { try { sessionStorage.setItem(KEY, JSON.stringify([...left])); } catch { /* kept until the tab loads again */ } };

export default async function templatePage(ctx: PageCtx) {
  title("Template");
  data.clear(AT);
  const id = ctx.query.get("id") ?? "", t = (await load<AdminMail>(AT)).templates.find((x) => x.id === id);
  if (id && !t) return go("/admin/mail?tab=templates");
  const only = ({ name, en, zh }: Text): Text => ({ name, en, zh });
  let over = false;
  const was = signal<Text>(t ? only(t) : { name: "", en: { subject: "", body: "" }, zh: { subject: "", body: "" } }), text = signal<Text>(left.get(id) ?? was.peek()), back = signal(left.has(id));
  left.delete(id);
  keep();
  const dirty = computed(() => JSON.stringify(text.value) !== JSON.stringify(was.value));
  onCleanup(() => { if (!over && dirty.peek()) { left.set(id, text.peek()); keep(); } });
  listen(window, "beforeunload", (e) => { if (dirty.peek()) e.preventDefault(); });
  const set = (part: Partial<Text>) => { missing.value = null; text.value = { ...text.peek(), ...part }; };

  const missing = signal<string | null>(null), dropping = signal(false);
  const save = action(() => send<{ id: string }>(`${AT}-template`, { ...text.peek(), id }), {
    done: (r) => { was.value = text.peek(); back.value = false; toast("Template saved"); if (!id) { over = true; go(`/admin/mail/template?id=${r.id}`); } },
  });
  const press = () => {
    const d = text.peek();
    missing.value = !d.name.trim() ? "Give the template a name." : lacks(d);
    if (!missing.peek()) void save.run();
  };
  const erase = action(() => send(`${AT}-template-drop`, { id }), { done: () => { over = true; toast("Template deleted"); go("/admin/mail?tab=templates"); } });
  const name = <input id="mlname" maxlength="60" autocomplete="off" value={text.peek().name} onInput={(e: Event) => set({ name: (e.target as HTMLInputElement).value })} /> as HTMLInputElement;

  show(
    <div class="mlpage">
      <div class="mlhead"><a class="mlback" href="/admin/mail?tab=templates"><Html html={ic("left")} />Templates</a><span class="meta" role="status">{() => (dirty.value ? "Not saved" : id ? "Saved" : "")}</span></div>
      <Compose text={text as never} change={set} to={() => me.peek().user ?? { name: "", email: "" }}
        rows={<div class="mlrow"><label for="mlname">Name</label>{name}</div>} />
      <div class="mlsend">
        {() => back.value && dirty.value && <p class="mlline"><span>Your changes from last time are still here</span><button type="button" onClick={() => { text.value = was.peek(); name.value = was.peek().name; back.value = false; }}>Drop them</button></p>}
        {() => (dropping.value
          ? <p class="mlline"><span>Delete this template?</span><button type="button" class="danger" disabled={() => erase.busy.value} onClick={() => erase.run()}>Yes, delete it</button><button type="button" onClick={() => { dropping.value = false; }}>Keep it</button></p>
          : <p class="mlline"><button type="button" class="primary" disabled={() => save.busy.value || (!!id && !dirty.value)} onClick={press}>Save</button>{id && !dirty.value && <a class="btn" href={`/admin/mail/edit?from=${id}`}>Write a mail with it</a>}{id && <button type="button" class="mlquiet plainred mlend" onClick={() => { dropping.value = true; }}>Delete</button>}</p>)}
        {() => { const why = missing.value ?? save.error.value ?? erase.error.value; return why && <p class="ferr" role="alert">{why}</p>; }}
      </div>
    </div>,
  );
}
