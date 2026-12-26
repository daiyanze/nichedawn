/** Pro on the account page: until when somebody has it, buying it in yuan or as a subscription in US dollars, what they paid, cancelling, and asking for the money back. Not there while it cannot be bought and never was. Credits (credits.tsx) come after it, on what is read here. */
import type { ProCurrency, ProOrder, ProPage, ProPlan, ProSub } from "../../src/me";
import { plansOf, PRO } from "../../src/config";
import { PAID } from "../../src/places";
import { action, onMount, setQuery, signal } from "../../lean";
import { CreditsPart } from "./credits";
import { readUses } from "../lib/left";
import { readMe } from "../lib/me";
import { data, load, send } from "../lib/site";
import { lang } from "../shell/i18n";

/** Where Stripe lets people change their card and read their receipts. */
const LINK = "https://app.link.com";
const AT = "/api/account/pro", clears = [AT];
const PLAN: Record<ProPlan, string> = { day: "1 day", month: `${PRO.days.month} days`, year: "1 year" };
const day = (at: number) => new Date(at).toLocaleDateString("sv-SE"); // 2027-01-22, on the reader's own calendar
const minute = (at: number) => `${day(at)} ${new Date(at).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" })}`;
/** Whether the money can still come back, under what was bought. */
const Back = ({ of }: { of: ProOrder | ProSub }) => (of.used ? <small>Used past the limit for money back, so the money stays paid</small> : of.back === null || ("start" in of && of.start !== null) ? null : <small>{`Money back until ${day(of.back)}, as long as no day goes past the limit for money back`}</small>);
const DAY = `Start it when you need it, within ${PRO.startDays} days`;
const SIGN: Record<ProCurrency, string> = { cny: "¥", usd: "$" };
/** An end that is near needs its hour. */
const endOf = (at: number) => (at - Date.now() < 2 * 86400_000 ? minute(at) : day(at));

export function ProPart() {
  const page = signal<ProPage | null>(null), unread = signal(false), sure = signal<string | null>(null);
  /** The order somebody comes back from paying: "" when there is none, "late" while Stripe has not confirmed it. */
  const came = signal<"" | "asking" | "late" | "paid">("");
  const back = new URLSearchParams(location.search).get("paid") ?? "";
  /** Which way to pay is shown: the pricing page says it, or the language does. */
  const asks = new URLSearchParams(location.search), asked = asks.get("pay"), way = signal<"usd" | "yuan">(asked === "usd" || asked === "yuan" ? asked : lang === "en" ? "usd" : "yuan");
  /** The length of time picked on the pricing page: only that one is shown, until somebody asks for the others. */
  const plan0 = asks.get("plan"), picked = signal<ProPlan | null>(plan0 === "day" || plan0 === "month" || plan0 === "year" ? plan0 : null);
  let here!: HTMLElement;
  /** Said beside what was bought: the address says which of the two it was. */
  const forCredits = location.hash === "#credits";
  // what somebody may do has moved: the rail, the limits and the sponsors follow
  const moved = (p: ProPage) => { page.value = p; data.clear(); void readMe(); void readUses(); };

  const check = action(() => { came.value = "asking"; return send<ProPage>(`${AT}-check`, { id: back }, { clears }); }, {
    done: (p) => {
      const paid = p.orders.some((o) => o.id === back) || p.subs.some((s) => s.id === back) || p.credits.orders.some((o) => o.id === back);
      came.value = paid ? "paid" : "late";
      if (paid) { setQuery({ paid: "" }); moved(p); } else page.value = p;
    },
    failed: () => { came.value = "late"; return undefined; },
  });
  const buy = action(async (what: "buy" | "subscribe", plan: ProPlan, pay: "usd" | "yuan") => {
    const { url } = await send<{ url: string }>(`${AT}-${what}`, { plan, lang, pay });
    location.href = url;
    // the button stays busy until the browser has left
    await new Promise((r) => setTimeout(r, 8000));
  });
  const refund = action((id: string) => send<ProPage>(`${AT}-refund`, { id }, { clears }), { done: (p) => { sure.value = null; came.value = ""; moved(p); } });

  const stop = action((what: "cancel" | "back", id: string) => send<ProPage>(`${AT}-${what}`, { id }, { clears }), { done: (p) => { sure.value = null; came.value = ""; moved(p); } });
  const start = action((id: string) => send<ProPage>(`${AT}-start`, { id }, { clears }), { done: (p) => { came.value = ""; moved(p); } });

  onMount(() => {
    data.clear(AT);
    void load<ProPage>(AT).then((p) => { page.value = p; if (back) void check.run(); if (location.hash === "#pro") requestAnimationFrame(() => here.scrollIntoView()); }, () => { unread.value = true; });
  });

  const Order = ({ o }: { o: ProOrder }) => (
    <div class="setrow">
      <span><span>{PLAN[o.plan]}</span><small>{`Paid ${SIGN[o.currency]}${o.price} on ${day(o.paid)}`}</small>{o.start !== null && <small>{`Start it by ${minute(o.start)}. It then lasts 24 hours`}</small>}<Back of={o} /></span>
      {o.state === "asked" ? <span class="meta">The money is on its way back</span> : o.state === "refunded" ? <span class="meta">Money sent back</span>
        : o.back !== null ? <>{() => (sure.value === o.id
          ? <span class="setacts"><button type="button" class="danger" disabled={() => refund.busy.value} onClick={() => refund.run(o.id)}>{o.start !== null ? "Yes, send it back" : "Yes, end these days"}</button><button type="button" onClick={() => { sure.value = null; refund.clear(); }}>Keep it</button></span>
          : <span class="setacts"><button type="button" class="quiet" title={`Until ${day(o.back!)}`} onClick={() => { sure.value = o.id; }}>Ask for the money back</button>{o.start !== null && <button type="button" class="primary" disabled={() => start.busy.value} onClick={() => start.run(o.id)}>Start now</button>}</span>)}</>
        : o.starts === null ? <span class="meta">Not started in time</span>
        : <span class="meta">{o.plan === "day" ? `${minute(o.starts)} to ${minute(o.ends!)}` : `${day(o.starts)} to ${day(o.ends!)}`}</span>}
    </div>
  );

  const Sub = ({ s }: { s: ProSub }) => {
    const ask = (key: string) => { stop.clear(); sure.value = key; };
    const yes = (what: "cancel" | "back", words: string) => <span class="setacts"><button type="button" class="danger" disabled={() => stop.busy.value} onClick={() => stop.run(what, s.id)}>{words}</button><button type="button" onClick={() => { sure.value = null; stop.clear(); }}>Keep it</button></span>;
    return (
      <div class="setrow">
        <span><span>{`$${s.price} a ${s.plan}`}</span>
          <small>{s.state === "late" ? "The last payment did not go through. Change your card at Link" : s.renews ? `Renews on ${day(s.until!)}` : s.state === "active" ? `Cancelled. It runs until ${day(s.until!)}` : `Since ${day(s.paid)}`}</small>
          {(s.state === "active" || s.state === "late") && <small><a href={LINK}>Card and receipts at Link</a></small>}<Back of={s} /></span>
        {s.state === "asked" ? <span class="meta">The money is on its way back</span> : s.state === "refunded" ? <span class="meta">Money sent back</span> : s.state === "ended" ? <span class="meta">Ended</span>
          : <>{() => (sure.value === `${s.id}-back` ? yes("back", "Yes, end it now") : sure.value === `${s.id}-cancel` ? yes("cancel", "Yes, cancel the subscription")
            : <span class="setacts">{s.back !== null && <button type="button" class="quiet" title={`Until ${day(s.back)}`} onClick={() => ask(`${s.id}-back`)}>Ask for the money back</button>}{s.renews && <button type="button" onClick={() => ask(`${s.id}-cancel`)}>Cancel subscription</button>}</span>)}</>}
      </div>
    );
  };

  const Came = () => <>{() => came.value === "paid" ? <p class="meta" role="status">Thank you, the payment is through</p>
    : came.value === "asking" ? <p class="meta" role="status">Looking for your payment</p>
    : came.value === "late" && <div class="setrow" role="status"><span><span>The payment is not confirmed yet</span><small>This can take a minute. If you paid, nothing is lost</small></span><button type="button" onClick={() => check.run()}>Look again</button></div>}</>;

  return <>{() => {
    const p = page.value;
    if (unread.value && back) return <p class="ferr" role="alert">Could not read this. Open the page again</p>;
    if (!p || !(p.offer || p.until || p.orders.length || p.subs.length)) return null;
    const { offer } = p, runs = p.subs.find((s) => s.renews);
    // said of Pro as a whole when it holds for each length that is sold, or else beside those it holds for
    const sells = offer ? [offer.once, offer.sub].flatMap((s) => (s ? plansOf(s) : [])) : PAID, none = (of: ProPlan[]) => !!p.hides && of.length > 0 && of.every((x) => p.hides!.includes(x));
    const Buy = ({ what, plan, name, more, price, pay }: { what: "buy" | "subscribe"; plan: ProPlan; name: string; more: string; price: string; pay: "usd" | "yuan" }) => (
      <div class="setrow"><span><span>{name}</span><small>{more}</small>{p.hides?.includes(plan) && !none(sells) && <small>No sponsors on the site</small>}</span>
        <span class="setacts prbuy"><b translate="no">{price}</b><button type="button" class={{ primary: plan === picked.peek() }} disabled={() => buy.busy.value} aria-label={what === "subscribe" ? `Subscribe, ${name}` : p.until ? `Add ${name}` : `Buy ${name}`} onClick={() => buy.run(what, plan, pay)}>{what === "subscribe" ? "Subscribe" : p.until ? "Add" : "Buy"}</button></span></div>
    );
    return (
      <section class="set" id="pro" ref={(el: HTMLElement) => { here = el; }}>
        <div class="setname"><h2>Pro</h2><p>{none(sells) ? "Higher daily limits, and no sponsors on the site" : "Higher daily limits"}</p>{offer && <p><a href="/pricing">What it gives</a></p>}</div>
        <div>
          {p.until !== null && !runs && <div class="setrow"><span><span>{`You have Pro until ${endOf(p.until)}`}</span><small>It does not renew itself</small></span></div>}
          {!forCredits && <Came />}
          {p.subs.map((s) => <Sub s={s} />)}
          {() => stop.error.value && <p class="ferr" role="alert">{stop.error.value}</p>}
          {offer && !runs && <>{() => {
            const { once, sub } = offer, card = !!sub && (!once || way.value === "usd"), open = card ? sub!.open : once!.open, sold = plansOf(card ? sub! : once!), one = picked.value && sold.includes(picked.value) ? picked.value : null, shown = sold.filter((x) => !one || x === one);
            if (!sold.length) return null;
            return <>
              {once && sub && !one && <div class="adseg prways" role="group" aria-label="How to pay">
                <button type="button" aria-pressed={String(card)} onClick={() => { buy.clear(); way.value = "usd"; }}>US dollars, by card</button>
                <button type="button" aria-pressed={String(!card)} onClick={() => { buy.clear(); way.value = "yuan"; }}>Yuan, Alipay or WeChat Pay</button>
              </div>}
              <p class="meta">{`Money back within ${PRO.refundDays} days, as long as no day goes past the limit for money back`}</p>
              {card && <p class="meta">Taxes are included. Not for buyers in China</p>}
              {!open && <p class="meta">Only administrators can buy it for now</p>}
              {card
                ? shown.map((plan) => <Buy what={plan === "day" ? "buy" : "subscribe"} pay="usd" plan={plan} name={plan === "day" ? PLAN.day : plan === "month" ? "Monthly" : "Yearly"} more={plan === "day" ? DAY : "Renews until you cancel"} price={`$${sub![plan]}`} />)
                : shown.map((plan) => <Buy what="buy" pay="yuan" plan={plan} name={PLAN[plan]} more={plan === "day" ? DAY : "Paid once, with Alipay or WeChat Pay"} price={`¥${once![plan]}`} />)}
              {one && <button type="button" class="linkbtn" onClick={() => { buy.clear(); picked.value = null; }}>See all prices</button>}
            </>;
          }}</>}
          {() => buy.error.value && <p class="ferr" role="alert">{buy.error.value}</p>}
          {p.orders.map((o) => <Order o={o} />)}
          {() => start.error.value && <p class="ferr" role="alert">{start.error.value}</p>}
          {() => refund.error.value && <p class="ferr" role="alert">{refund.error.value}</p>}
        </div>
      </section>
    );
  }}<CreditsPart page={page} way={way} came={() => forCredits && <Came />} moved={moved} /></>;
}
