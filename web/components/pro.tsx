/** Pro on the account page: until when somebody has it, buying it, what they paid, and asking for the money back. Not there while it cannot be bought and never was. */
import type { ProOrder, ProPage, ProPlan } from "../../src/me";
import { PRO } from "../../src/config";
import { action, onMount, setQuery, signal } from "../../lean";
import { readUses } from "../lib/left";
import { readMe } from "../lib/me";
import { data, load, send } from "../lib/site";
import { lang } from "../shell/i18n";

const AT = "/api/account/pro", clears = [AT];
const PLAN: Record<ProPlan, string> = { day: "1 day", month: `${PRO.days.month} days`, year: "1 year" };
const day = (at: number) => new Date(at).toLocaleDateString("sv-SE"); // 2027-01-22, on the reader's own calendar
const minute = (at: number) => `${day(at)} ${new Date(at).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" })}`;
/** An end that is near needs its hour. */
const endOf = (at: number) => (at - Date.now() < 2 * 86400_000 ? minute(at) : day(at));

export function ProPart() {
  const page = signal<ProPage | null>(null), unread = signal(false), sure = signal<string | null>(null);
  /** The order somebody comes back from paying: "" when there is none, "late" while Stripe has not confirmed it. */
  const came = signal<"" | "asking" | "late" | "paid">("");
  const back = new URLSearchParams(location.search).get("paid") ?? "";
  let here!: HTMLElement;
  // what somebody may do has moved: the rail, the limits and the sponsors follow
  const moved = (p: ProPage) => { page.value = p; data.clear(); void readMe(); void readUses(); };

  const check = action(() => { came.value = "asking"; return send<ProPage>(`${AT}-check`, { id: back }, { clears }); }, {
    done: (p) => {
      const paid = p.orders.some((o) => o.id === back);
      came.value = paid ? "paid" : "late";
      if (paid) { setQuery({ paid: "" }); moved(p); } else page.value = p;
    },
    failed: () => { came.value = "late"; return undefined; },
  });
  const buy = action(async (plan: ProPlan) => {
    const { url } = await send<{ url: string }>(`${AT}-buy`, { plan, lang });
    location.href = url;
    // the button stays busy until the browser has left
    await new Promise((r) => setTimeout(r, 8000));
  });
  const refund = action((id: string) => send<ProPage>(`${AT}-refund`, { id }, { clears }), { done: (p) => { sure.value = null; came.value = ""; moved(p); } });

  const start = action((id: string) => send<ProPage>(`${AT}-start`, { id }, { clears }), { done: (p) => { came.value = ""; moved(p); } });

  onMount(() => {
    data.clear(AT);
    void load<ProPage>(AT).then((p) => { page.value = p; if (back) void check.run(); if (location.hash === "#pro") requestAnimationFrame(() => here.scrollIntoView()); }, () => { unread.value = true; });
  });

  const Order = ({ o }: { o: ProOrder }) => (
    <div class="setrow">
      <span><span>{PLAN[o.plan]}</span><small>{`Paid ¥${o.price} on ${day(o.paid)}`}</small>{o.start !== null && <small>{`Start it by ${minute(o.start)}. It then lasts 24 hours`}</small>}</span>
      {o.state === "asked" ? <span class="meta">The money is on its way back</span> : o.state === "refunded" ? <span class="meta">Money sent back</span>
        : o.back !== null ? <>{() => (sure.value === o.id
          ? <span class="setacts"><button type="button" class="danger" disabled={() => refund.busy.value} onClick={() => refund.run(o.id)}>{o.start !== null ? "Yes, send it back" : "Yes, end these days"}</button><button type="button" onClick={() => { sure.value = null; refund.clear(); }}>Keep it</button></span>
          : <span class="setacts"><button type="button" class="quiet" title={`Until ${day(o.back!)}`} onClick={() => { sure.value = o.id; }}>Ask for the money back</button>{o.start !== null && <button type="button" class="primary" disabled={() => start.busy.value} onClick={() => start.run(o.id)}>Start now</button>}</span>)}</>
        : o.starts === null ? <span class="meta">Not started in time</span>
        : <span class="meta">{o.plan === "day" ? `${minute(o.starts)} to ${minute(o.ends!)}` : `${day(o.starts)} to ${day(o.ends!)}`}</span>}
    </div>
  );

  return <>{() => {
    const p = page.value;
    if (unread.value && back) return <p class="ferr" role="alert">Could not read this. Open the page again</p>;
    if (!p || !(p.sale || p.until || p.orders.length)) return null;
    const { sale } = p;
    return (
      <section class="set" id="pro" ref={(el: HTMLElement) => { here = el; }}>
        <div class="setname"><h2>Pro</h2><p>Higher daily limits, and no sponsors on the site</p>{sale && <p><a href="/pricing">What it gives</a></p>}</div>
        <div>
          {p.until !== null && <div class="setrow"><span><span>{`You have Pro until ${endOf(p.until)}`}</span><small>It does not renew itself</small></span></div>}
          {() => came.value === "paid" ? <p class="meta" role="status">Thank you, the payment is through</p>
            : came.value === "asking" ? <p class="meta" role="status">Looking for your payment</p>
            : came.value === "late" && <div class="setrow" role="status"><span><span>The payment is not confirmed yet</span><small>This can take a minute. If you paid, nothing is lost</small></span><button type="button" onClick={() => check.run()}>Look again</button></div>}
          {p.trial && <p class="meta">Only administrators can buy it for now</p>}
          {sale && (["day", "month", "year"] as const).map((plan) => (
            <div class="setrow"><span><span>{PLAN[plan]}</span><small>{plan === "day" ? `Start it when you need it, within ${PRO.startDays} days` : "Paid once, with Alipay or WeChat Pay"}</small></span>
              <span class="setacts prbuy"><b translate="no">{`¥${sale[plan]}`}</b><button type="button" disabled={() => buy.busy.value} aria-label={p.until ? `Add ${PLAN[plan]}` : `Buy ${PLAN[plan]}`} onClick={() => buy.run(plan)}>{p.until ? "Add" : "Buy"}</button></span></div>
          ))}
          {() => buy.error.value && <p class="ferr" role="alert">{buy.error.value}</p>}
          {p.orders.map((o) => <Order o={o} />)}
          {() => start.error.value && <p class="ferr" role="alert">{start.error.value}</p>}
          {() => refund.error.value && <p class="ferr" role="alert">{refund.error.value}</p>}
        </div>
      </section>
    );
  }}</>;
}
