/** /removal: a publisher asks for an entry to be corrected or taken off the site. ?id= fills in the extension, ?confirm= is the key of the mail that proves the address. */
import { idIn } from "../../src/items";
import type { RequestForm, RequestSent } from "../../src/me";
import { action, handleSubmit, signal, type PageCtx } from "../../lean";
import { docVars } from "../lib/docvars";
import { storePage } from "../lib/links";
import { load, send, show, title } from "../lib/site";
import { lang } from "../shell/i18n";

/** Pressed, not just opened: mail programs open links on their own to look at them. */
const Confirm = ({ of }: { of: string }) => {
  const name = signal<string | null>(null);
  const press = action(() => send<{ name: string }>("/api/request/confirm", { key: of }), { done: (r) => { name.value = r.name; } });
  return (
    <div class="rqcard">
      {() => (name.value !== null
        ? <><h1>Your address is confirmed</h1><p translate="no">{name.value}</p><p>We write to you as soon as your request is handled. You can close this page</p></>
        : <>
          <h1>Confirm your address</h1>
          <p>This shows that the request came from you</p>
          <button type="button" class="lgbtn primary" disabled={() => press.busy.value} onClick={() => press.run()}>This address is mine</button>
          {() => press.error.value && <p class="ferr" role="alert">{press.error.value}</p>}
        </>)}
    </div>
  );
};

const Sent = ({ r, email, days }: { r: RequestSent; email: string; days: number }) => (
  <div class="rqcard" role="status">
    <h1>{r.mailed ? "One more step: open the mail we sent you" : "We have your request"}</h1>
    <p><span>{r.mailed ? "Sent to" : "We write to"}</span> <b translate="no">{email}</b></p>
    <p>{r.mailed ? "Its link confirms that the address is yours. Without it we cannot tell whether you publish the extension" : "The mail that confirms your address could not be sent. Your request is kept all the same"}</p>
    <p>{`We handle requests within ${days} days`}</p>
  </div>
);

export default async function removalPage(ctx: PageCtx) {
  title("Corrections and removal");
  const key = ctx.query.get("confirm");
  if (key) return show(<Confirm of={key} />);
  const form = await load<RequestForm>("/api/request"), id = ctx.query.get("id") ?? "", issues = docVars().issues;
  if (!form.open) {
    return show(
      <div class="rqcard">
        <h1>Correct or remove an entry</h1>
        <p>Everything here comes from public store pages. If you publish an extension, you can have its entry corrected or taken off the site</p>
        <p>Open an issue on GitHub with the extension's store link. Issues are public, so leave out personal details</p>
        <p><a class="btn" href={issues}>Open an issue on GitHub</a></p>
      </div>,
    );
  }
  const kind = signal<"remove" | "correct">("remove"), sent = signal<{ r: RequestSent; email: string } | null>(null);
  const ask = action((v: Record<string, unknown>) => send<RequestSent>("/api/request", { ...v, lang }), { done: (r, v) => { sent.value = { r, email: String(v.email).trim() }; } });
  const Kind = ({ of, label, note }: { of: "remove" | "correct"; label: string; note: string }) => (
    <label class="rqkind"><input type="radio" name="kind" value={of} checked={of === kind.peek()} onChange={() => { kind.value = of; }} /><span><b>{label}</b><span class="meta">{note}</span></span></label>
  );
  const Form = () => (
    <div class="rqcard">
      <h1>Correct or remove an entry</h1>
      <p>For whoever publishes the extension. Everything here comes from its public store page</p>
      <form ref={(f: HTMLFormElement) => handleSubmit(f, (v) => ask.run(v), {
        item: (v) => !idIn(String(v ?? "")) && "Paste the address of its page in the Chrome Web Store",
        words: (v) => kind.peek() === "correct" && !String(v ?? "").trim() && "Say what is wrong and what it should be",
      })}>
        <label for="rqitem">Store link or ID</label>
        <input id="rqitem" name="item" required value={idIn(id) ? storePage(id) : ""} placeholder="https://chromewebstore.google.com/detail/…" autocomplete="off" />
        <fieldset>
          <legend>What should we do?</legend>
          <Kind of="remove" label="Remove it" note="It leaves the site, and later scans skip it" />
          <Kind of="correct" label="Correct it" note="What the store itself shows has to be changed there first; we then read it again" />
        </fieldset>
        <label for="rqwords">{() => (kind.value === "correct" ? "What is wrong, and what should it be?" : "Anything we should know? (optional)")}</label>
        <textarea id="rqwords" name="words" rows="4" maxlength={form.words}></textarea>
        <label for="rqemail">E-mail</label>
        <input id="rqemail" name="email" type="email" required autocomplete="email" aria-describedby="rqhint" />
        <p class="meta" id="rqhint">Use the contact address shown on the store page: that is how we know the extension is yours</p>
        <button type="submit" class="lgbtn primary" disabled={() => ask.busy.value}>Send the request</button>
        {() => ask.error.value && <p class="ferr" role="alert">{ask.error.value}</p>}
      </form>
      <p class="lgsmall">{`We handle requests within ${form.days} days and answer by e-mail.`} The <a href="/legal/privacy">privacy policy</a> says what we keep. You can also <a href={issues}>open an issue on GitHub</a>, in public</p>
    </div>
  );
  show(<>{() => (sent.value ? <Sent r={sent.value.r} email={sent.value.email} days={form.days} /> : <Form />)}</>);
}
