/** /mail-off?k=: the link in a mail an administrator wrote to people with an account. Pressed, not just opened: mail programs open links on their own to look at them. */
import { action, signal, type PageCtx } from "../../lean";
import { q, send, show, title } from "../lib/site";

export default function mailOffPage(ctx: PageCtx) {
  title("Mails from Nichedawn");
  const key = ctx.query.get("k") ?? "", done = signal(false);
  const off = action(() => send(`/api/mail-off?k=${q(key)}`), { done: () => { done.value = true; } });
  show(
    <div class="rqcard">
      {() => (done.value
        ? <><h1>You will get no more mails like this</h1><p>You can turn them on again on your <a href="/account">account page</a>. We still write when your account or our terms are concerned</p></>
        : <>
          <h1>Stop mails about Nichedawn?</h1>
          <p>Login codes still reach you, and so does what concerns your account or our terms</p>
          <button type="button" class="lgbtn primary" disabled={() => off.busy.value} onClick={() => off.run()}>Stop them</button>
          {() => off.error.value && <p class="ferr" role="alert">{off.error.value}</p>}
        </>)}
    </div>,
  );
}
