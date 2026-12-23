/** /wins/new: send in an extension built from a term found here. ?term= and ?id= fill in the form. */
import { WINS } from "../../../src/config";
import { idIn } from "../../../src/items";
import type { MyWins } from "../../../src/me";
import { action, handleSubmit, signal, type PageCtx } from "../../../lean";
import { LoginForm } from "../../components/login";
import { storePage } from "../../lib/links";
import { me } from "../../lib/me";
import { send, show, title } from "../../lib/site";
import { lang } from "../../shell/i18n";

export default function sendWinPage(ctx: PageCtx) {
  title("Send in your extension");
  const { user, login } = me.peek();
  if (!user) return show(login === "off" ? <div class="rqcard"><h1>Send in your extension</h1><p>This is not open yet</p></div> : <div class="spologin"><LoginForm heading="Log in to send in your extension" lede="Best with the contact address shown on its store page: that is how we know it is yours" /></div>);
  const id = ctx.query.get("id") ?? "", sent = signal(false);
  const go = action((v: Record<string, unknown>) => send<MyWins>("/api/account/win-send", { ...v, lang }, { clears: ["/api/account/wins"] }), { done: () => { sent.value = true; } });
  const Sent = () => (
    <div class="rqcard" role="status">
      <h1>We have it</h1>
      <p>We look whether the extension is yours, then it goes on the page. We may write to you at this address:</p>
      <p><b translate="no">{user.email}</b></p>
      <p class="acts"><a class="btn" href="/wins">Back to Wins</a></p>
    </div>
  );
  const Form = () => (
    <div class="rqcard">
      <h1>Send in your extension</h1>
      <p>For an extension you built from a term you found here. We look at it, then everybody can see it</p>
      <form ref={(f: HTMLFormElement) => handleSubmit(f, (v) => go.run(v), { item: (v) => !idIn(String(v ?? "")) && "Paste the address of its page in the Chrome Web Store" })}>
        <label for="winitem">Store link or ID</label>
        <input id="winitem" name="item" required value={idIn(id) ? storePage(id) : ""} placeholder="https://chromewebstore.google.com/detail/…" autocomplete="off" aria-describedby="winhint" />
        <p class="meta" id="winhint"><span>You are logged in as</span> <b translate="no">{user.email}</b><br /><span>If that is not the contact address on the store page, tell us at the end how we can see that it is yours</span></p>
        <label for="winterm">The term you built it for</label>
        <input id="winterm" name="term" required maxlength="80" value={ctx.query.get("term") ?? ""} autocomplete="off" />
        <label for="winwords">In your own words (optional)</label>
        <textarea id="winwords" name="words" rows="3" maxlength={WINS.words} placeholder="What it does, and what made you pick this term"></textarea>
        <label for="winby">Name to show (optional)</label>
        <input id="winby" name="by" maxlength={WINS.by} autocomplete="off" />
        <label for="winsite">Your website (optional)</label>
        <input id="winsite" name="site" inputmode="url" maxlength={WINS.site} placeholder="example.com" autocomplete="url" />
        <label for="winproof">How can we tell it is yours? (only we read this)</label>
        <input id="winproof" name="proof" maxlength={WINS.words} autocomplete="off" />
        <label class="rqkind"><input type="checkbox" name="mine" required /><span>I publish this extension, and what I wrote here may be shown to everybody</span></label>
        <button type="submit" class="lgbtn primary" disabled={() => go.busy.value}>Send it in</button>
        {() => go.error.value && <p class="ferr" role="alert">{go.error.value}</p>}
      </form>
      <p class="lgsmall">You can take it down at any time. The <a href="/legal/privacy">privacy policy</a> says what we keep</p>
    </div>
  );
  show(<>{() => (sent.value ? <Sent /> : <Form />)}</>);
}
