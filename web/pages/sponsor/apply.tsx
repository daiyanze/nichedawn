/**
 * /sponsor/apply: asking for a place. Everything is filled in and looked at first; the login comes with the sending.
 * ?place= ticks one (or all, or mail). ?edit=<id> changes one we have not said yes to, ?words=<id> only the text of one that is
 * approved or up, ?again=<id> goes on with one. What is typed for a new one stays in this browser until it is sent.
 */
import { SPONSOR } from "../../../src/config";
import { addDays, answerBy, dayOf, dayWords, dealOf, firstFree, isDay, isFree, isPlace, lastDay, PLACES, priceOf } from "../../../src/places";
import type { MySponsorships, SponsorPlace, Sponsorship } from "../../../src/me";
import { action, computed, signal, type PageCtx } from "../../../lean";
import { LoginForm } from "../../components/login";
import { Bar, noWords, PLACE, Preview, savedWords, Was, WordFields, wrongIn, type Words, type Wrong } from "../../components/sponsorform";
import { me } from "../../lib/me";
import { readForm, readMine } from "../../lib/sponsor";
import { app, BASE, data, kept, send, show, title } from "../../lib/site";
import { lang } from "../../shell/i18n";

interface Draft extends Words { places: SponsorPlace[]; mail: boolean; start: string; note: string }
const KEEP = "sponsor", HERE = `${BASE}/sponsor/apply`;
type Kind = "new" | "edit" | "words" | "again";

function keptDraft(): Partial<Draft> {
  try { return (JSON.parse(kept.get(KEEP) ?? "{}") as Partial<Draft>) ?? {}; } catch { return {}; }
}
const wordsOf = ({ name, line, zh, url, logo }: Words): Words => ({ name, line, zh, url, logo });

export default async function applyPage(ctx: PageCtx) {
  const kind: Kind = (["edit", "words", "again"] as const).find((k) => ctx.query.get(k)) ?? "new", form = await readForm();
  title(kind === "new" ? "Apply to sponsor" : kind === "words" ? "Change the text" : kind === "edit" ? "Change the application" : "Go on for 30 days");
  if (kind !== "new" && !me.peek().user) return show(<Bar on="mine" trial={form.trial} />, <div class="spologin"><LoginForm heading="Log in to see your sponsorships" lede="With the address you used when you applied" /></div>);
  const old = kind === "new" ? null : (await readMine()).list.find((s) => s.id === ctx.query.get(kind)) ?? null;
  const right: Record<Exclude<Kind, "new">, (s: Sponsorship) => boolean> = { edit: (s) => s.state === "open" || s.state === "ask", words: (s) => (s.state === "approved" || s.state === "paid") && s.ends >= form.today, again: () => true };
  if (kind !== "new" && !(old && right[kind](old))) return show(<Bar on="mine" trial={form.trial} />, <div class="spodone"><h1>This one can no longer be changed</h1><p>It may have moved on since the page was opened</p><p class="acts"><a class="btn primary" href={`${BASE}/sponsor/mine`}>See how it stands</a></p></div>);

  const forSale = PLACES.filter((p) => form.prices.places[p].open), asked = ctx.query.get("place"), was = kind === "new" ? keptDraft() : {};
  // its own days are not in its way
  const taken = kind === "edit" ? form.taken.filter((t) => !(old!.places.includes(t.place) && t.start === old!.start && t.ends === old!.ends)) : form.taken;
  const goesOn = kind === "again" && old!.state === "paid" && old!.ends >= form.today ? addDays(old!.ends, 1) : null, first = goesOn && goesOn < form.first ? goesOn : form.first;
  const places = signal<SponsorPlace[]>((asked === "all" ? PLACES : isPlace(asked) ? [asked] : asked === "mail" ? [] : old?.places ?? was.places ?? ["table"]).filter((p) => forSale.includes(p)));
  const mail = signal(asked ? asked === "mail" : !!was.mail), free = computed(() => firstFree(taken, places.value, goesOn ?? form.first));
  const wasStart = kind === "edit" ? old!.start : was.start, okDay = (d: string | undefined): d is string => isDay(d) && d >= first && d <= form.last;
  /** null: the first free day, whichever that is for the places ticked. */
  const own = signal<string | null>(okDay(wasStart) && isFree(taken, places.peek(), wasStart) ? wasStart : null), start = computed(() => own.value ?? free.value);
  const words: Words = { ...noWords(), ...wordsOf({ ...noWords(), ...(kind === "words" ? old!.next ?? old! : old ?? was) } as Words) }, look = signal<Words>({ ...words });
  let note = kind === "edit" ? old!.note : was.note ?? "";
  const tab = signal<SponsorPlace | "mail">(places.peek()[0] ?? (mail.peek() ? "mail" : "table"));
  const tried = signal(false), wrong = computed((): Wrong => (tried.value ? wrongIn(look.value) : {})), step = signal<"form" | "login" | "sent">("form"), sent = signal<MySponsorships | null>(null);
  const keep = () => { if (kind === "new") kept.set(KEEP, JSON.stringify({ ...look.peek(), places: places.peek(), mail: mail.peek(), start: own.peek() ?? undefined, note })); };
  const set = (part: Partial<Words>) => { look.value = { ...look.peek(), ...part }; ship.clear(); keep(); };

  const ship = action(async (): Promise<MySponsorships> => {
    const w = wordsOf(look.peek()), id = old?.id;
    if (kind === "words") return send<MySponsorships>("/api/sponsor/words", { id, ...w });
    let got: MySponsorships | null = null;
    // the wish first: it can be sent twice without harm, an application cannot
    if (mail.peek()) got = await send<MySponsorships>("/api/sponsor/wish", { on: true });
    if (places.peek().length) got = await send<MySponsorships>(`/api/sponsor/${kind === "edit" ? "edit" : "apply"}`, { id, ...w, places: places.peek(), start: start.peek(), note, lang });
    return got!;
  }, { done: (r) => {
    data.clear();
    if (kind === "new") kept.set(KEEP, null);
    sent.value = r; step.value = "sent"; app.scrollIntoView();
  } });

  const dayWrong = () => {
    const d = start.value;
    if (!places.value.length) return null;
    if (!isDay(d) || d < first || d > form.last) return `Choose a day from ${dayWords(first, "en", form.today)} to ${dayWords(form.last, "en", form.today)}`;
    return isFree(taken, places.value, d) ? null : "Somebody has booked some of these days";
  };
  const nothing = () => !places.value.length && !(mail.value && kind === "new");
  const go = () => {
    if (nothing()) return;
    if (places.peek().length || kind === "words") {
      tried.value = true;
      const bad = Object.keys(wrongIn(look.peek()))[0];
      if (bad) return void document.getElementById(`spo${bad}`)?.focus();
      if (kind !== "words" && dayWrong()) return void document.getElementById("spostart")?.focus();
    }
    if (me.peek().user) return void ship.run();
    keep(); step.value = "login"; app.scrollIntoView();
  };

  const tick = (p: SponsorPlace, on: boolean) => { places.value = PLACES.filter((x) => (x === p ? on : places.peek().includes(x))); if (on) tab.value = p; ship.clear(); keep(); };
  const Row = ({ name, where, price, on, off, change }: { name: string; where: string; price: string; on: boolean | (() => boolean); off?: boolean; change?: (on: boolean) => void }) => (
    <label class={off ? "sporowpick off" : "sporowpick"}><input type="checkbox" checked={on} disabled={off} onChange={(e: Event) => change?.((e.target as HTMLInputElement).checked)} /><span><b>{name}</b><span class="meta">{where}</span></span><span class="n">{price}</span></label>
  );
  const total = () => priceOf(form.prices, places.value);
  const offer = dealOf(form.prices), all = () => places.value.length === PLACES.length;
  const deal = () => (!offer || !places.value.length ? null : all() ? savedWords(offer) : `All three together are $${offer.price} instead of $${offer.was}`);

  const Days = () => (
    <section class="spodays"><h2><label for="spostart">The first day</label></h2>
      <div class="spologoset"><input id="spostart" type="date" min={first} max={form.last} value={() => start.value} aria-invalid={() => (dayWrong() ? "true" : undefined)} onChange={(e: Event) => { own.value = (e.target as HTMLInputElement).value; ship.clear(); keep(); }} />
        {() => { const d = start.value; return isDay(d) && !dayWrong() && <span class="meta">{`${SPONSOR.days} days, until ${dayWords(lastDay(d), "en", form.today)}`}</span>; }}</div>
      {() => { const w = dayWrong(); return w && <p class="ferr" role="alert">{w}</p>; }}
      {() => own.value !== null && own.value !== free.value && free.value <= form.last && <p><button type="button" class="linkbtn" onClick={() => { own.value = null; ship.clear(); keep(); }}>{`Take the first free day, ${dayWords(free.value, "en", form.today)}`}</button></p>}
    </section>
  );
  const heading = { new: "Apply to sponsor", edit: "Change the application", words: "Change the text", again: "Go on for 30 days" }[kind];
  const lede = { new: me.peek().user ? "What you type stays in this browser until you send it" : "Fill it in first and log in only to send it. What you type stays in this browser until then", edit: "Your place stays yours while you change it. We look at it again once you send it", words: "What is shown now stays until we have looked at the new text", again: "Everything is as it was. Change what you like" }[kind];
  const button = () => {
    if (kind === "words") return "Send the new text";
    if (kind === "edit") return "Send the changes";
    const only = !places.value.length && mail.value;
    return me.value.user ? (only ? "Tell me when it opens" : "Send the application") : only ? "Log in, and tell me when it opens" : "Log in and send";
  };

  const Form = () => (
    <>
      <div class="spohead"><h1>{heading}</h1><p>{lede}</p>{old?.said && kind === "edit" && <><p class="meta">What we asked you to change</p><blockquote class="adquote" translate="no">{old.said}</blockquote></>}</div>
      <div class="spoform">
        <form id="spoform" novalidate onSubmit={(e: Event) => { e.preventDefault(); go(); }}>
          {kind !== "words" && <fieldset><legend>Where</legend>
            {PLACES.map((p) => { const { price, open } = form.prices.places[p]; return <Row name={PLACE[p].name} where={open ? PLACE[p].where : "Not for sale at the moment"} price={`$${price}`} on={places.peek().includes(p)} off={!open} change={(on) => tick(p, on)} />; })}
            {forSale.length === PLACES.length && <Row name="GitHub page" where="Comes with all three places above, at no extra cost" price="No extra cost" on={all} off />}
            <Row name="Chrome extension" where="Not open yet. It opens once the extension is in the Chrome Web Store" price="" on={false} off />
            {kind === "new" && <Row name="Weekly mail" where="Not open yet. Tick it and we write to you when it is" price="No cost" on={mail.peek()} change={(on) => { mail.value = on; if (on) tab.value = "mail"; ship.clear(); keep(); }} />}
          </fieldset>}
          {() => (kind !== "words" && places.value.length > 0 ? <Days /> : null)}
          <section class={() => (kind === "words" || places.value.length ? "spowords" : "spowords off")}><h2>What it says</h2>
            <WordFields now={words} wrong={() => wrong.value} set={set} />
            {kind !== "words" && <div class="spofield"><label for="sponote">Anything else? (optional)</label><textarea id="sponote" rows="3" maxlength={SPONSOR.note} onInput={(e: Event) => { note = (e.target as HTMLTextAreaElement).value; keep(); }}>{note}</textarea></div>}
          </section>
        </form>
        <div class="sposide">
          <Preview words={() => look.value} tab={() => tab.value} pick={(t) => { tab.value = t; }} tabs={kind === "words" ? old!.places : undefined} mail={kind === "new"} />
          {kind !== "words" && <div class="spototal"><span>Total</span><span>{() => offer && all() && <><Was n={offer.was} /> </>}<b>{() => `$${total()}`}</b></span><span class="meta">{deal}</span></div>}
          <button type="submit" form="spoform" class="btn primary spofull" disabled={() => ship.busy.value || (kind !== "words" && nothing())}>{button}</button>
          {() => ship.error.value && <p class="ferr" role="alert">{ship.error.value}</p>}
          <p class="meta">{kind === "words" ? "We look at it within two working days" : () => (places.value.length ? "Nothing to pay now. The link to pay comes by mail once we have said yes" : "Nothing to pay. You get one mail, when it opens")}</p>
        </div>
      </div>
    </>
  );
  const Sent = () => {
    const by = dayWords(dayOf(answerBy(Date.now())), "en", form.today), booked = kind === "words" || places.peek().length > 0, id = kind === "words" || kind === "edit" ? old!.id : sent.peek()!.list.reduce((a, b) => (b.at > a.at ? b : a), sent.peek()!.list[0])?.id;
    return (
      <div class="spodone" role="status">
        <h1>{booked ? `We have it, and answer by ${by}` : "We write to you when the weekly mail opens"}</h1>
        <p>{kind === "words" ? "The text that is up now stays until then" : booked ? "Your place is kept from now on. Our answer comes by mail, with the link to pay. There is nothing to pay yet" : "One mail, and nothing else"}</p>
        {booked && mail.peek() && <p>We also write to you when the weekly mail opens</p>}
        <p class="acts">{booked ? <><a class="btn primary" href={`${BASE}/sponsor/mine?id=${id}`}>See how it stands</a>{kind !== "words" && <a class="btn" href={`${HERE}?edit=${id}`}>Change something</a>}</> : <a class="btn primary" href={`${BASE}/sponsor`}>Back to the places</a>}</p>
      </div>
    );
  };

  show(
    <Bar on="apply" trial={form.trial} />,
    <div class="spo">{() => (step.value === "sent" ? <Sent /> : step.value === "login"
      ? <div class="spologin"><LoginForm heading="Log in to send it" lede="We write to this address. What you filled in is kept" next={`${HERE}?send=1`} /><button type="button" class="linkbtn" onClick={() => { step.value = "form"; }}>Back to the form</button></div>
      : <Form />)}</div>,
  );
  // back from the login that the sending asked for
  if (kind === "new" && ctx.query.get("send") === "1") {
    history.replaceState(history.state, "", HERE);
    if (me.peek().user) go();
  }
}
