/**
 * Logging in: the card with the ways in (LoginForm), the page that stands where a closed page would be (loginInstead),
 * and what the public summary of a term or an extension carries below it.
 */
import { CONTACT } from "../../src/config";
import type { Feature, OverCredits, Way } from "../../src/me";
import { action, handleSubmit, Html, HttpError, onCleanup, onMount, signal, stripBase, type Child, type PageCtx } from "../../lean";
import { me, over } from "../lib/me";
import { FEATURE } from "../lib/features";
import { human, warmUp } from "../lib/human";
import { hour, uses } from "../lib/left";
import { byLeft, inCredits } from "../lib/uses";
import { Name } from "./uses";
import { greeting, skyArt } from "../lib/sky";
import { app, BASE, fmt, send, show, summaryOf, title } from "../lib/site";
import { lang } from "../shell/i18n";
import { underSummary } from "./summary";

const GOOGLE = '<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"/><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z"/><path fill="#FBBC05" d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1z"/><path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"/></svg>';
const GITHUB = '<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>';
export const WAY: Record<Exclude<Way, "email">, { name: string; mark: string }> = { google: { name: "Google", mark: GOOGLE }, github: { name: "GitHub", mark: GITHUB } };

const TAKEN = "This mailbox already has an account. Log in with the address you used the first time, perhaps without the part after +";

/** What a login that came back from Google or GitHub without one says, by its code in the address. */
export function whyNot(code: string | null): string | null {
  if (!code) return null;
  if (code === "access_denied") return "The login was cancelled";
  if (/banned/i.test(code)) return "This account has been closed";
  if (/already_linked/i.test(code)) return "That login already belongs to another account here";
  if (/mailbox_taken/i.test(code)) return TAKEN;
  if (/unable_to_create_user|email_not_found|not_verified/i.test(code)) return "That account has no confirmed e-mail address. Confirm it there first, or log in with a code";
  return "The login did not go through. Try again";
}

const RESEND_SECONDS = 60;

/** The ways in, then the code when one was mailed. `next` is the page to be on afterwards (default: this one). */
export function LoginForm({ heading, lede, next }: { heading: string; lede: string; next?: string }) {
  const { ways } = me.peek();
  const to = next ?? location.pathname + location.search;
  const mailed = signal<string | null>(null), wait = signal(0);
  const came = whyNot(new URLSearchParams(location.search).get("error"));

  const leave = action(async (way: Exclude<Way, "email">) => {
    const { url } = await send<{ url: string }>("/api/auth/sign-in/social", { provider: way, callbackURL: to, errorCallbackURL: `${BASE}/login` });
    location.href = url;
    // the button stays busy until the browser has left
    await new Promise((r) => setTimeout(r, 8000));
  });
  // where the check for robots shows itself, in the step that is on
  let check: HTMLElement;
  const Check = () => <div class="lgcheck" ref={(el: HTMLElement) => { check = el; }} />;
  const mail = action(async (email: string) => send("/api/auth/code", { email, lang, human: await human(check) }), { done: (_, email) => { mailed.value = email; wait.value = RESEND_SECONDS; } });
  const enter = action(async (otp: string) => {
    await send("/api/auth/sign-in/email-otp", { email: mailed.peek(), otp });
    // a new page load, not a redraw: what the browser fetched ahead for this page was refused, and would be used again
    if (next) location.href = next;
    else location.reload();
    await new Promise((r) => setTimeout(r, 8000));
  }, { failed: (e) => (e instanceof HttpError && /banned/i.test(JSON.stringify(e.body)) ? "This account has been closed" : e instanceof HttpError && /mailbox_taken/i.test(JSON.stringify(e.body)) ? TAKEN : e instanceof HttpError && e.status < 429 ? "That code is not right, or it is too old" : undefined) });

  const tick = setInterval(() => { if (wait.peek() > 0) wait.value--; }, 1000);
  onCleanup(() => clearInterval(tick));

  const Problem = ({ text }: { text: () => string | null }) => <>{() => { const t = text(); return t && <p class="ferr" role="alert">{t}</p>; }}</>;

  const Start = () => (
    <>
      <div class="lghead"><h1>{heading}</h1><p>{lede}</p></div>
      {came && <p class="ferr" role="alert">{came}</p>}
      {ways.some((w) => w !== "email") && (
        <div class="lgways">
          {ways.map((w) => w !== "email" && <button type="button" class="lgbtn plain" disabled={() => leave.busy.value} onClick={() => leave.run(w)}><Html html={WAY[w].mark} />{`Continue with ${WAY[w].name}`}</button>)}
          <Problem text={() => leave.error.value} />
        </div>
      )}
      {ways.includes("email") && ways.length > 1 && <div class="lgor">or with e-mail</div>}
      {ways.includes("email") && (
        <form ref={(f: HTMLFormElement) => handleSubmit(f, (v) => mail.run(String(v.email).trim()))}>
          <label for="lgmail">E-mail</label>
          <input id="lgmail" name="email" type="email" required autocomplete="email" placeholder="you@example.com" onFocus={warmUp} />
          <Check />
          <button type="submit" class="lgbtn primary" disabled={() => mail.busy.value}>Send a code</button>
          <Problem text={() => mail.error.value} />
        </form>
      )}
      {!ways.length && <p class="meta">Login is not set up yet</p>}
      {() => { const { trialDays: d, login } = me.value; return d ? <p class="lgsmall">{d === 1 ? "A new account has the limits of Pro on its first day" : `A new account has the limits of Pro for its first ${d} days`}<span>, free. After that you need Pro</span></p> : login === "on" && <p class="lgsmall">Most of the site needs Pro</p>; }}
      <p class="lgsmall">The first login makes your account. By going on you agree to the <a href="/legal/terms">terms</a> and the <a href="/legal/privacy">privacy policy</a></p>
    </>
  );
  const Code = () => {
    const box = <input id="lgcode" name="otp" class="lgcode" inputmode="numeric" autocomplete="one-time-code" required pattern="[0-9]{6}" maxlength="6" placeholder="000000" /> as HTMLInputElement;
    // the sixth digit sends it: typed, pasted or filled in from the mail
    box.addEventListener("input", () => { box.value = box.value.replace(/\D/g, "").slice(0, 6); enter.clear(); if (box.value.length === 6) void enter.run(box.value).then(() => { if (enter.error.peek()) box.select(); }); });
    onMount(() => box.focus());
    return (
      <>
        <div class="lghead"><h1>Enter the 6‑digit code</h1><p><span>Sent to</span> <b translate="no">{mailed.peek()}</b></p></div>
        <form ref={(f: HTMLFormElement) => handleSubmit(f, (v) => enter.run(String(v.otp)))}>
          <label for="lgcode">Code</label>
          {box}
          <Problem text={() => enter.error.value} />
          <button type="submit" class="lgbtn primary" disabled={() => enter.busy.value}>Log in</button>
        </form>
        <div class="lgagain">
          <button type="button" class="linkbtn" disabled={() => mail.busy.value} onClick={() => { mailed.value = null; enter.clear(); mail.clear(); }}>Use another address</button>
          {() => (wait.value > 0 ? <span class="meta">{`Send again in ${wait.value} s`}</span> : <button type="button" class="linkbtn" disabled={() => mail.busy.value} onClick={() => mail.run(mailed.peek()!)}>Send again</button>)}
        </div>
        <Check />
        <Problem text={() => mail.error.value} />
        <p class="lgsmall">Nothing there? Look in the spam folder. The code works for 10 minutes</p>
      </>
    );
  };
  // which step is on changes when an address is mailed or given up, not when a second code goes to the same one
  return <div class="lgcard">{() => (mailed.value ? <Code /> : <Start />)}</div>;
}

/** The sky behind a login (lib/sky.ts): it fills the panel, and what is in it is set on it. */
const Sky = ({ children }: { children?: Child }) => <div class="lgsky"><Html html={skyArt()} /><div class="lgin">{children}</div></div>;

/** The login page itself, and what stands in for a closed page. */
export const LoginPage = ({ next }: { next?: string }) => (
  <Sky><LoginForm heading={greeting(new Date().getHours())} lede="Which new extensions gain users, which keywords just appeared, and what is worth building" next={next} /></Sky>
);

const MORE = {
  term: ["Users and new extensions, day by day", "Every rival with its users, rating and launch date", "How extensions that came this late have done", "A build prompt for your coding agent"],
  item: ["Every user count kept for it, as a chart", "Permissions, versions and what changed", "The publisher's other extensions", "The keywords it came up under"],
};

/** Under the public summary of a term or an extension: what the login adds, and the login. */
const AfterSummary = ({ kind }: { kind: "term" | "item" }) => (
  <div class="lgrest">
    <div class="lgside"><h2>With a login</h2><ul>{MORE[kind].map((m) => <li>{m}</li>)}</ul></div>
    <LoginForm heading="Log in" lede="You stay on this page" />
  </div>
);

/** The pages anyone may open: the guide, the login, the form for publishers, the pages for sponsors, the launch helper and the Wins page, which ask for a login themselves. */
const OPEN = /^\/(login|launch|removal|mail-off|sponsor(\/.*)?|wins(\/.*)?|method(\/.*)?)$/;

/** What to draw where a closed page would be; nothing for an open one. */
export function loginInstead(ctx: PageCtx) {
  const path = stripBase(location.pathname, BASE);
  if (OPEN.test(path)) return undefined;
  const kind = path === "/term" ? "term" as const : path === "/item" ? "item" as const : null;
  if (!kind) return () => { title("Log in"); show(<LoginPage />); };
  const what = kind === "term" ? (ctx.query.get("t") ?? "").trim().toLowerCase() : ctx.query.get("id") ?? "";
  return () => {
    // opened by its address: the public summary is on screen and stays, the login goes under it
    const first = summaryOf(what);
    if (first) return underSummary(first, <AfterSummary kind={kind} />);
    title(kind === "term" ? what || "Term" : "Extension");
    show(kind === "term" && what ? <h1 translate="no">{what}</h1> : null, <AfterSummary kind={kind} />);
  };
}

/** Where a page would be that is closed to everybody for now. */
export const closedNote = () => { title("Closed"); show(<h1>This page is closed at the moment</h1>, <p class="meta">It may open again later</p>); };

/** In place of a page that takes Pro, for somebody with a login and no trial (any more): why, how to go on, and what is still theirs. */
export function endedNote(feature: Feature, credits: OverCredits | null = null) {
  const { user, sold } = me.peek(), at = user?.past?.at;
  title("Needs Pro");
  const note = (
    <div class="lgover">
      <h1>{at ? "Your free trial is over" : "This needs Pro"}</h1>
      <p class="lgused"><span>{FEATURE[feature]}</span><b>Needs Pro</b></p>
      {at && <p class="meta">{`It ended on ${new Date(at).toLocaleDateString("sv-SE")}`}</p>}
      {sold ? <p class="acts"><a class="btn primary" href="/pricing">Get Pro</a></p> : <p>Pro is not on sale at the moment</p>}
      {credits && <p class="meta">{credits.left ? `One use takes ${inCredits(credits.cost)}, and you have ${fmt(credits.left)}` : `Or by the use, for ${inCredits(credits.cost)} each`}</p>}
      {credits?.sold && <p class="acts"><a class="btn" href={`${BASE}/account#credits`}>Buy credits</a></p>}
      <Still but={feature} />
      <p class="lgsmall">Your account, your lists and what you bought are still there</p>
      <p class="lgsmall"><a href={`${BASE}/account`}>Go to your account</a></p>
    </div>
  );
  const first = app.querySelector<HTMLElement>(".summary");
  if (first) underSummary(first, note);
  else app.replaceChildren(<Sky>{note}</Sky>);
}
/** The rest does not stop with this one. */
const Still = ({ but }: { but: Feature }) => <>{() => {
  const { limited, free } = byLeft(uses.value?.features ?? []), still = [...free, ...limited.filter((l) => l.left && l.id !== but).map((l) => l.id)];
  return still.length > 0 && <div class="lgstill"><h2>You can still use</h2><p>{still.map((id) => <Name id={id} />)}</p></div>;
}}</>;

/**
 * In place of a page once the day's uses of what it needs are used up (seen, lib/me.ts): which they were, when the next
 * ones come, and what a login or Pro gives; with Pro, where to ask for more. A page's public summary stays, with the note under it.
 */
export function overNote() {
  const o = over.peek()!;
  if (o.ended) return endedNote(o.feature, o.credits);
  const pro = me.peek().sold ? o.pro : null, more = o.member && (o.member.limit === null || o.member.limit > o.limit), at = hour(o.resets);
  const note = (
    <div class="lgover">
      <h1>{o.month ? "That was all the data for now" : o.rows || o.terms ? "That was all the data for today" : "That was all for today"}</h1>
      <p class="lgused"><span>{o.terms ? "Terms you were shown" : o.rows ? "Extensions you were shown" : FEATURE[o.feature]}</span><b>{o.month ? `${fmt(o.limit)} extensions in 30 days` : o.terms ? `${fmt(o.limit)} different terms a day` : o.rows ? `${fmt(o.limit)} extensions a day` : `${fmt(o.limit)} a day`}</b></p>
      <p class="meta">{o.month ? `More comes on ${new Date(o.resets).toLocaleDateString("en-CA")}` : `The next ones come at ${at}, your time`}</p>
      {/* the rows are used up for every list and page of extensions at once */}
      {me.peek().user && !o.rows && !o.terms && <Still but={o.feature} />}
      {pro && <p class="acts"><a class="btn primary" href="/pricing">{pro.limit === null ? "Go on without a limit with Pro" : o.month ? `${fmt(pro.limit)} in 30 days with Pro` : `${fmt(pro.limit)} a day with Pro`}</a></p>}
      {o.credits && <p class="meta">{o.credits.left ? `One more takes ${inCredits(o.credits.cost)}, and you have ${fmt(o.credits.left)}` : `One more takes ${inCredits(o.credits.cost)}`}</p>}
      {o.credits?.sold && <p class="acts"><a class={pro ? "btn" : "btn primary"} href={`${BASE}/account#credits`}>Buy credits and go on now</a></p>}
      {/* nothing higher to buy: whoever needs more says how much, which tells whether a larger plan is worth making */}
      {me.peek().user?.pro && <p class="lgmore"><span>Not enough?</span> <a href={`mailto:${CONTACT}?subject=${encodeURIComponent(`Nichedawn Pro: ${o.terms ? "Terms a day" : o.rows ? "Extensions a day" : FEATURE[o.feature]}`)}`}>Tell us how many you need</a> <span class="meta" translate="no">{CONTACT}</span></p>}
      {me.peek().user && !o.rows && !o.terms && <p class="lgsmall"><a href={`${BASE}/account#uses`}>See what you have left today</a></p>}
      {more && <LoginForm heading={o.member!.limit === null ? `No limit for ${o.member!.days} days with a new account` : `${fmt(o.member!.limit)} a day for ${o.member!.days} days with a new account`} lede="You stay on this page" />}
    </div>
  );
  const first = app.querySelector<HTMLElement>(".summary");
  if (first) underSummary(first, note);
  else app.replaceChildren(<Sky>{note}</Sky>);
}
