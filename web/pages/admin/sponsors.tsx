/**
 * /admin/sponsors: who wants to sponsor the site and who does, one at a time (?id=); ?tab=days shows which place is taken when,
 * ?tab=prices what each costs and whether any of it is open to others, ?tab=plans who sees no sponsors, ?tab=add takes one down for somebody who wrote to us.
 */
import { PRO, SPONSOR } from "../../../src/config";
import { addDays, answerBy, between, dayOf, dayWords, dealOf, firstFree, hostOf, lastDay, PAID, PLACES, PLANS, priceOf, SITE } from "../../../src/places";
import type { AdminSponsorDone, AdminSponsors, AdminSponsorship, SponsorLink, SponsorPlace, SponsorPlan, SponsorPrices, SponsorTaken, Tongue } from "../../../src/me";
import { action, computed, For, setQuery, signal, type PageCtx } from "../../../lean";
import { noWords, PLACE, Places, Preview, WordFields, wrongIn, type Words, type Wrong } from "../../components/sponsorform";
import { BASE, data, load, send, show, title } from "../../lib/site";
import { ago } from "../../lib/when";
import { readWaiting } from "../../shell/admin";
import { lang } from "../../shell/i18n";
import { STEP } from "../sponsor/mine";

const LIST = "/api/admin/sponsors";
type Tab = "list" | "days" | "prices" | "plans" | "add";
const TABS: [Tab, string][] = [["list", "Sponsors"], ["days", "Who is where when"], ["prices", "Places and prices"], ["plans", "Plans without sponsors"]];
const PLAN: Record<SponsorPlan, string> = { free: "Free account", trial: "Free trial", day: "Pro, 1 day", month: `Pro, a month or ${PRO.days.month} days`, year: "Pro, 1 year" };
const HELD = ["open", "ask", "approved", "paid"];
const value = (e: Event) => (e.target as HTMLInputElement).value;

export default async function sponsorsPage(ctx: PageCtx) {
  title("Sponsors");
  const asked = ctx.query.get("tab") as Tab, page = signal(await load<AdminSponsors>(LIST));
  const tab = signal<Tab>(["days", "prices", "plans", "add"].includes(asked) ? asked : "list"), picked = signal<string | null>(ctx.query.get("id")), problem = signal<string | null>(null);
  const today = page.peek().today, day = (d: string) => dayWords(d, "en", today);
  const go = (t: Tab, id: string | null = null) => { problem.value = null; picked.value = id; tab.value = t; setQuery({ tab: t === "list" ? "" : t, id: id ?? "" }); };
  const put = (d: AdminSponsorDone) => { data.clear(); page.value = d.page; problem.value = d.error; void readWaiting(); };
  const waits = (s: AdminSponsorship) => s.state === "open" || s.refund === "asked" || (!!s.next && s.ends >= today && (s.state === "approved" || s.state === "paid"));

  /** What somebody has to do about it carries a dot; the rest is plain. */
  const state = (s: AdminSponsorship): [text: string, mark: boolean] => {
    if (s.refund === "asked") return ["Send the money back", true];
    if (s.state === "open") { const late = answerBy(s.since) - page.peek().now < 86400_000; return [late ? "Answer today" : `Answer by ${day(dayOf(answerBy(s.since)))}`, late]; }
    if (waits(s)) return ["New text to look at", true];
    if (s.state === "ask") return ["Waits for their change", false];
    if (s.state === "approved") return [`To be paid by ${day(dayOf(s.due!))}`, false];
    if (s.state === "paid") return [s.start > today ? `Starts on ${day(s.start)}` : s.ends >= today ? `Up until ${day(s.ends)}` : `Ended on ${day(s.ends)}`, false];
    return [s.refund === "done" ? "Taken down, money sent back" : STEP[s.state], false];
  };
  const State = ({ s }: { s: AdminSponsorship }) => { const [text, mark] = state(s); return mark ? <span class="chipst u-odd"><i></i>{text}</span> : <span>{text}</span>; };

  // ---- one of them

  const One = ({ s }: { s: AdminSponsorship }) => {
    const shown = s.next ?? s, line = signal(shown.line), zh = signal(shown.zh), look = signal<SponsorPlace | "mail">(s.places[0]), tongue = signal<Tongue>(lang), pay = signal(""), reply = signal(""), receipt = signal("");
    const more = signal<"decline" | "ask" | "stop" | "longer" | null>(null), days = signal("1"), back = signal(true), link = signal<SponsorLink | null>(null);
    const act = action((what: string, body: object = {}) => send<AdminSponsorDone>(`/api/admin/sponsor-${what}`, { id: s.id, reply: reply.peek().trim(), ...body }), { done: put });
    const news = !!s.next && waits(s), fresh = s.state === "open" || news;
    const check = action(() => load<SponsorLink>(`/api/admin/sponsor-link?id=${encodeURIComponent(s.id)}`, { signal: null }), { done: (l) => { link.value = l; } });
    if (fresh) void check.run();
    const host = hostOf(shown.url), theirs = s.email.split("@")[1], same = host === theirs || host.endsWith(`.${theirs}`) || theirs.endsWith(`.${host}`);
    const Line = ({ of, label, id }: { of: typeof line; label: string; id: string }) => <><label for={id}>{label}</label><input id={id} value={of.peek()} maxlength={SPONSOR.line} onInput={(e: Event) => { of.value = value(e); }} />{() => !of.value.trim() && <p class="chipst u-odd"><i></i>They left this one to you</p>}</>;
    const Reply = ({ label }: { label: string }) => <><label for="adsreply">{label}</label><textarea id="adsreply" rows="4" maxlength={SPONSOR.note} onInput={(e: Event) => { reply.value = value(e); }}>{reply.peek()}</textarea></>;
    const both = () => ({ line: line.peek(), zh: zh.peek() }), half = () => !line.value.trim() || !zh.value.trim();
    const other = (what: NonNullable<ReturnType<typeof more.peek>>, text: string) => <button type="button" aria-expanded={() => String(more.value === what)} onClick={() => { more.value = more.peek() === what ? null : what; }}>{text}</button>;
    return (
      <>
        <button type="button" class="linkbtn adclose" onClick={() => go("list")}>All sponsors</button>
        <h2 translate="no">{s.name}</h2>
        <p class="meta">{`Asked ${ago(s.at)}`}</p>
        {() => problem.value && <p class="ferr" role="alert"><span>It is done, but the mail did not go out:</span> <span translate="no">{problem.value}</span></p>}
        <Preview words={() => ({ ...shown, line: line.value, zh: zh.value })} tab={() => look.value} pick={(t) => { look.value = t; }} tabs={s.places} l={() => tongue.value} />
        <div class="adseg" role="group" aria-label="Whose page">{(["en", "zh"] as const).map((l) => <button type="button" aria-pressed={() => String(tongue.value === l)} onClick={() => { tongue.value = l; }}>{l === "en" ? "On English pages" : "On Chinese pages"}</button>)}</div>
        <dl class="adfacts">
          <div><dt>Where</dt><dd><Places of={s.places} /></dd></div>
          <div><dt>When</dt><dd>{`${day(s.start)} to ${day(s.ends)}`}</dd></div>
          <div><dt>Price</dt><dd>{`$${s.price}`}</dd></div>
          <div><dt>From</dt><dd translate="no">{s.email}</dd></div>
          <div><dt>Link</dt><dd><a href={shown.url} translate="no">{host}</a></dd></div>
          {s.state === "paid" && s.start <= today && <div><dt>Views and clicks</dt><dd>{`${s.counts.reduce((n, c) => n + c.views, 0).toLocaleString("en-US")} and ${s.counts.reduce((n, c) => n + c.clicks, 0).toLocaleString("en-US")}`}</dd></div>}
        </dl>
        {fresh && <ul class="adchecks">
          <li>{() => { const l = link.value; return !l ? <span class="meta">{check.error.value ? "The link could not be tried" : "Trying the link…"}</span> : !l.opens ? <span class="chipst u-odd"><i></i>{l.status ? `The link answers with an error (${l.status})` : "The link does not open"}</span> : hostOf(`https://${l.host}`) !== host ? <span class="chipst u-odd"><i></i>{`The link opens, but ends at ${l.host}`}</span> : <span>The link opens and leads nowhere else</span>; }}</li>
          <li>{same ? "Their mail address belongs to the same site" : <span class="meta">Their mail address is not from that site. That is common, and only something to know</span>}</li>
        </ul>}
        {s.note && <><h3>What they added</h3><blockquote class="adquote" translate="no">{s.note}</blockquote></>}

        {fresh && (
          <div class="adform">
            <h3>{news ? "The new text" : "Your answer"}</h3>
            <Line of={line} label="In one line, in English" id="adsline" /><Line of={zh} label="In one line, in Chinese" id="adszh" />
            {!news && s.price > 0 && <><label for="adspay">Link to pay</label><input id="adspay" type="url" placeholder="https://buy.stripe.com/…" onInput={(e: Event) => { pay.value = value(e); }} /><p class="meta">{`Make a payment link over $${s.price} in Stripe, for one payment only, and paste it here`}</p></>}
            <Reply label={news ? "A word to them (needed if you say no)" : "A word to them (needed unless you say yes)"} />
            <p class="acts">
              <button type="button" class="primary" disabled={() => act.busy.value || half() || (!news && s.price > 0 && !pay.value.trim())} onClick={() => (news ? act.run("words-ok", both()) : act.run("approve", { pay: pay.peek(), ...both() }))}>{news ? "Take the new text" : "Say yes and send the link"}</button>
              {news ? <button type="button" disabled={() => act.busy.value || !reply.value.trim()} onClick={() => act.run("words-no")}>Keep the old one</button>
                : <><button type="button" disabled={() => act.busy.value || !reply.value.trim()} onClick={() => act.run("ask")}>Ask for a change</button><button type="button" disabled={() => act.busy.value || !reply.value.trim()} onClick={() => act.run("decline")}>Say no</button></>}
            </p>
          </div>
        )}
        {(s.state === "approved" || s.state === "lapsed") && !news && (
          <div class="adform">
            <h3>{s.state === "lapsed" ? "Did they pay after all?" : "When the money is there"}</h3>
            <label for="adsreceipt">Link to the receipt (optional)</label><input id="adsreceipt" type="url" placeholder="https://pay.stripe.com/receipts/…" onInput={(e: Event) => { receipt.value = value(e); }} />
            <p class="acts"><button type="button" class="primary" disabled={() => act.busy.value} onClick={() => act.run("paid", { receipt: receipt.peek(), reply: "" })}>It is paid</button>{s.state === "approved" && other("decline", "Take back the yes")}</p>
            <p class="meta">{s.start < today ? "The first day is over, so it gets all its days from today" : "It then goes up by itself on its first day"}</p>
          </div>
        )}
        {s.refund === "asked" && <div class="adform"><h3>{`Send $${s.price} back in Stripe first`}</h3><p class="acts"><button type="button" class="primary" disabled={() => act.busy.value} onClick={() => act.run("refunded", { reply: "" })}>The money is sent back</button></p></div>}
        {s.state === "paid" && !news && <p class="acts adother">{other("longer", "Add days")}{s.ends >= today && other("stop", "Take it down")}</p>}
        {() => more.value === "longer" ? (
          <div class="adform"><label for="adsdays">How many days</label><input id="adsdays" type="number" min="1" max={SPONSOR.days} value={days.peek()} onInput={(e: Event) => { days.value = value(e); }} /><Reply label="A word to them (optional)" /><p class="acts"><button type="button" class="primary" disabled={() => act.busy.value} onClick={() => act.run("longer", { n: Number(days.peek()) })}>Add them</button></p></div>
        ) : more.value === "stop" ? (
          <div class="adform"><Reply label="Why it comes down" /><label class="adcheck"><input type="checkbox" checked={back.peek()} onChange={(e: Event) => { back.value = (e.target as HTMLInputElement).checked; }} /><span>They get the money back</span></label><p class="acts"><button type="button" class="danger" disabled={() => act.busy.value || !reply.value.trim()} onClick={() => act.run("stop", { refund: back.peek() })}>Take it down now</button></p></div>
        ) : more.value === "decline" ? (
          <div class="adform"><Reply label="Why not after all" /><p class="acts"><button type="button" class="danger" disabled={() => act.busy.value || !reply.value.trim()} onClick={() => act.run("decline")}>Take it back and tell them</button></p></div>
        ) : null}
        {() => act.error.value && <p class="ferr" role="alert">{act.error.value}</p>}
        {s.said && !fresh && <><h3>What you wrote last</h3><blockquote class="adquote" translate="no">{s.said}</blockquote></>}
        <h3>What has happened</h3><ul class="spolog">{s.log.map((l) => <li><span class="meta">{day(dayOf(l.at))}</span><span>{STEP[l.what]}</span></li>)}</ul>
      </>
    );
  };

  const List = () => {
    const one = computed(() => page.value.list.find((s) => s.id === picked.value) ?? null);
    return (
      <div class={() => (one.value ? "adusers adreq adspo on" : "adusers adreq adspo")}>
        <div class="adlist">
          {() => (page.value.list.length ? (
            <table>
              <thead><tr><th>Sponsor</th><th>From</th><th>Where</th><th>First day</th><th>State</th></tr></thead>
              <tbody><For each={() => page.value.list} key={(s) => s.id}>{(s) => (
                <tr aria-selected={() => String(picked.value === s.value.id)} onClick={() => go("list", s.value.id)}>
                  <td><button type="button" class="linkbtn" translate="no">{() => s.value.name}</button></td><td translate="no">{() => s.value.email}</td><td>{() => <Places of={s.value.places} />}</td><td>{() => day(s.value.start)}</td><td>{() => <State s={s.value} />}</td>
                </tr>
              )}</For></tbody>
            </table>
          ) : <p class="meta">Nobody has asked for a place yet</p>)}
          <button type="button" onClick={() => go("add")}>Add one by hand</button>
          {() => page.value.wishes > 0 && <p class="meta">{`${page.value.wishes} ${page.value.wishes === 1 ? "person wants" : "people want"} to know when the scheduled mail opens`}</p>}
        </div>
        {() => one.value && <aside class="adone"><One s={one.value} /></aside>}
      </div>
    );
  };

  // ---- the calendar

  const Days = () => {
    const span = 90, part = (d: string) => (Math.min(span, Math.max(0, between(today, d))) / span) * 100, list = page.peek().list.filter((s) => HELD.includes(s.state) && s.ends >= today && s.start < addDays(today, span));
    return (
      <div class="adspan">
        <span></span><div class="hours">{[0, 15, 30, 45, 60, 75].map((n) => <span style={`left:${(n / span) * 100}%`}>{day(addDays(today, n))}</span>)}</div>
        {PLACES.map((p) => <><span>{PLACE[p].name}</span><div class="adlane">{list.filter((s) => s.places.includes(p)).map((s) => <button type="button" class={s.state === "paid" ? "paid" : ""} translate="no" title={`${s.name}, ${dayWords(s.start, lang, today)} – ${dayWords(s.ends, lang, today)}`} style={`left:${part(s.start)}%;width:${part(addDays(s.ends, 1)) - part(s.start)}%`} onClick={() => go("list", s.id)}>{s.name}</button>)}</div></>)}
        <span></span><p class="meta">Dark ones are paid. The others only keep the place until they are</p>
      </div>
    );
  };

  // ---- the prices

  const Prices = () => {
    const draft = signal<SponsorPrices>(structuredClone(page.peek().prices)), sure = signal(false), changed = computed(() => JSON.stringify(draft.value) !== JSON.stringify(page.value.prices));
    const set = (p: Partial<SponsorPrices>) => { sure.value = false; save.clear(); draft.value = { ...draft.peek(), ...p }; };
    const save = action(() => send<AdminSponsorDone>("/api/admin/sponsor-prices", draft.peek()), { done: (d) => { sure.value = false; put(d); } });
    const opens = () => draft.value.on && !page.value.prices.on;
    const Row = ({ name, per, get, put: write }: { name: string; per: string; get: () => { price: number; open?: boolean }; put: (v: { price: number; open: boolean }) => void }) => (
      <tr><td><b>{name}</b></td><td><span class="adlimset"><span translate="no">$</span><input type="number" min="1" step="1" inputmode="numeric" aria-label={`${name}, price`} value={String(get().price)} onInput={(e: Event) => write({ price: Number(value(e)), open: get().open ?? false })} /><span class="meta">{per}</span></span></td>
        <td>{get().open === undefined ? <span class="meta">Not open yet, people can only ask to be told</span> : <span class="adseg" role="group" aria-label={name}>{([[true, "Open"], [false, "Paused"]] as const).map(([is, text]) => <button type="button" aria-pressed={() => { void draft.value; return String(get().open === is); }} onClick={() => write({ price: get().price, open: is })}>{text}</button>)}</span>}</td></tr>
    );
    const Place = ({ p }: { p: SponsorPlace }) => <Row name={PLACE[p].name} per={`for ${SPONSOR.days} days`} get={() => draft.peek().places[p]} put={(v) => set({ places: { ...draft.peek().places, [p]: v } })} />;
    return (
      <>
        <div class="adfind"><span class="adseg" role="group" aria-label="Who sees sponsors">
          <button type="button" aria-pressed={() => String(!draft.value.on)} onClick={() => set({ on: false })}>Only administrators</button>
          <button type="button" aria-pressed={() => String(draft.value.on)} onClick={() => set({ on: true })}>Open to everybody</button>
        </span></div>
        <p class="adlimnote">{() => (draft.value.on ? "Everybody can apply, and sponsors are shown on the site" : "Nobody else can open the pages for sponsors, and nobody else sees a sponsor on the site")}</p>
        <div class="adlist"><table class="adlimits adprices"><thead><tr><th>Place</th><th>Price</th><th>Can be asked for</th></tr></thead><tbody>
          {SITE.map((p) => <Place p={p} />)}
          <Row name="All three together" per={`for ${SPONSOR.days} days`} get={() => draft.peek().all} put={(all) => set({ all })} />
          <Place p="github" />
          <Row name="Scheduled mail" per="an issue" get={() => ({ price: draft.peek().mail })} put={(v) => set({ mail: v.price })} />
        </tbody></table></div>
        <div class="adlimbar">
          {() => (sure.value
            ? <><span>Everybody will be able to apply. Is Stripe set up, and does mail to our address for sponsors arrive?</span><button type="button" class="primary" disabled={() => save.busy.value} onClick={() => save.run()}>Yes, open it</button><button type="button" onClick={() => { sure.value = false; }}>Cancel</button></>
            : <button type="button" class="primary" disabled={() => !changed.value || save.busy.value} onClick={() => { if (opens()) sure.value = true; else void save.run(); }}>Save</button>)}
          {() => save.error.value && <p class="ferr" role="alert">{save.error.value}</p>}
        </div>
        <ul class="adlimfoot meta"><li>{() => { const d = dealOf(draft.value); return d ? `The pages for sponsors show all three as $${d.price}, with $${d.was} crossed out: the three prices above it added up` : "The pages for sponsors do not offer all three together: it saves nothing, or one of them is paused"; }}</li><li>A new price is for new applications. Whoever has asked already pays what they saw</li><li>A paused place takes no new applications. Whoever has it keeps it until their last day</li></ul>
      </>
    );
  };

  // ---- who sees none

  const Plans = () => {
    const draft = signal<SponsorPlan[]>(page.peek().prices.hides), changed = computed(() => draft.value.join() !== page.value.prices.hides.join());
    const put1 = (hides: SponsorPlan[]) => { save.clear(); draft.value = hides; };
    const save = action(() => send<AdminSponsorDone>("/api/admin/sponsor-plans", { hides: draft.peek() }), { done: put });
    /** Somebody paid for it with the promise that there are none. */
    const taken = () => PAID.some((p) => page.value.prices.hides.includes(p) && !draft.value.includes(p));
    return (
      <>
        <div class="adlist"><table class="adlimits adprices adports adfeats adplans"><thead><tr><th>Plan</th><th>Sponsors on the site</th></tr></thead><tbody>
          <tr><td><b>Without a login</b></td><td>Always shown</td></tr>
          {PLANS.map((p) => <tr><td><b id={`adplan-${p}`}>{PLAN[p]}</b></td><td><label class="adsw"><input type="checkbox" role="switch" aria-labelledby={`adplan-${p} adplans-hide`} checked={() => draft.value.includes(p)} onChange={(e: Event) => { const on = (e.target as HTMLInputElement).checked; put1(PLANS.filter((x) => (x === p ? on : draft.peek().includes(x)))); }} /><span>{() => (draft.value.includes(p) ? "Hidden" : "Shown")}</span></label></td></tr>)}
        </tbody></table></div>
        <span id="adplans-hide" hidden>Hide sponsors</span>
        <>{() => taken() && <p class="chipst u-odd"><i></i>Whoever has this plan now sees sponsors again too, and can ask for the price of the days that are left</p>}</>
        <div class="adlimbar">
          <button type="button" class="primary" disabled={() => !changed.value || save.busy.value} onClick={() => save.run()}>Save</button>
          {() => changed.value && <button type="button" onClick={() => put1(page.peek().prices.hides)}>Undo the changes</button>}
          {() => save.error.value && <p class="ferr" role="alert">{save.error.value}</p>}
        </div>
        <p class="meta">{() => (page.value.prices.on ? <><span>The pricing page shows this.</span> <a href="/pricing">See the pricing page</a></> : <><span>The pricing page does not mention sponsors until they are open to everybody.</span> <button type="button" class="linkbtn" onClick={() => go("prices")}>Places and prices</button></>)}</p>
      </>
    );
  };

  // ---- one by hand

  const Add = () => {
    const words: Words = noWords(), look = signal<Words>({ ...words }), tried = signal(false), wrong = computed((): Wrong => (tried.value ? wrongIn(look.value) : {}));
    const taken: SponsorTaken[] = page.peek().list.filter((s) => HELD.includes(s.state)).flatMap((s) => s.places.map((place) => ({ place, start: s.start, ends: s.ends })));
    const places = signal<SponsorPlace[]>(["table"]), start = signal(firstFree(taken, ["table"], today)), view = signal<SponsorPlace | "mail">("table"), price = signal(priceOf(page.peek().prices, ["table"])), email = signal(""), tongue = signal<Tongue>("en");
    const box = <input id="adsprice" type="number" min="0" value={String(price.peek())} onInput={(e: Event) => { price.value = Number(value(e)); }} /> as HTMLInputElement;
    const tick = (p: SponsorPlace, on: boolean) => {
      places.value = PLACES.filter((x) => (x === p ? on : places.peek().includes(x)));
      if (on) view.value = p;
      price.value = priceOf(page.peek().prices, places.peek()); box.value = String(price.peek()); start.value = firstFree(taken, places.peek(), today);
    };
    const save = action(() => send<AdminSponsorDone>("/api/admin/sponsor-add", { ...look.peek(), places: places.peek(), start: start.peek(), price: price.peek(), email: email.peek().trim(), lang: tongue.peek() }), { done: (d) => { put(d); go("list", d.id); } });
    return (
      <div class="spoform adadd">
        <form novalidate onSubmit={(e: Event) => { e.preventDefault(); tried.value = true; if (!Object.keys(wrongIn(look.peek())).length) void save.run(); }}>
          <p class="meta">For somebody who wrote to us. It then waits in the list like any other: say yes there, with the link to pay</p>
          <div class="spofield"><label for="adsmail">Their mail address</label><input id="adsmail" type="email" onInput={(e: Event) => { email.value = value(e); }} /><p class="meta">Once they log in with it, they see it under their sponsorships</p></div>
          <div class="spofield"><label for="adslang">We write to them in</label><select id="adslang" onChange={(e: Event) => { tongue.value = value(e) as Tongue; }}><option value="en">English</option><option value="zh">Chinese</option></select></div>
          <fieldset><legend>Where</legend>{PLACES.map((p) => <label class="sporowpick"><input type="checkbox" checked={places.peek().includes(p)} onChange={(e: Event) => tick(p, (e.target as HTMLInputElement).checked)} /><span><b>{PLACE[p].name}</b></span><span class="n">{`$${page.peek().prices.places[p].price}`}</span></label>)}</fieldset>
          <div class="spofield"><label for="adsstart">The first day</label><input id="adsstart" type="date" min={today} value={() => start.value} onChange={(e: Event) => { start.value = value(e); }} />{() => start.value && <p class="meta">{`${SPONSOR.days} days, until ${day(lastDay(start.value))}`}</p>}</div>
          <div class="spofield"><label for="adsprice">Price in dollars</label>{box}<p class="meta">0 for one that costs nothing</p></div>
          <WordFields now={words} wrong={() => wrong.value} set={(p) => { look.value = { ...look.peek(), ...p }; save.clear(); }} />
          <p class="acts"><button type="submit" class="primary" disabled={() => save.busy.value || !places.value.length}>Add it</button><button type="button" onClick={() => go("list")}>Cancel</button></p>
          {() => save.error.value && <p class="ferr" role="alert">{save.error.value}</p>}
        </form>
        <div class="sposide"><Preview words={() => look.value} tab={() => view.value} pick={(t) => { view.value = t; }} /></div>
      </div>
    );
  };

  const n = computed(() => page.value.list.filter(waits).length);
  show(
    <div class="phead"><h1>{() => (tab.value === "add" ? "Add a sponsor by hand" : n.value ? `${n.value} ${n.value === 1 ? "sponsor is" : "sponsors are"} waiting for you` : "No sponsor is waiting for you")}</h1><span class="meta">{() => (page.value.prices.on ? "Open to everybody" : <><span>Only administrators see it</span> <a href={`${BASE}/sponsor`}>Look at the page</a></>)}</span></div>,
    <div class="adfind"><span class="adseg" role="group" aria-label="What to look at">{TABS.map(([id, name]) => <button type="button" aria-pressed={() => String(tab.value === id || (id === "list" && tab.value === "add"))} onClick={() => go(id)}>{name}</button>)}</span></div>,
    <>{() => (tab.value === "list" ? <List /> : tab.value === "days" ? <Days /> : tab.value === "prices" ? <Prices /> : tab.value === "plans" ? <Plans /> : <Add />)}</>,
  );
}
