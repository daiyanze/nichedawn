/** /admin/pro: are Pro and credits sold and for how much, what one use takes in credits, what is missing before it can be, and who bought it. */
import type { AdminPro, CreditPack, Feature, ProPlan, ProPrices, ProSale, ProSold, ProState, ProSubState } from "../../../src/me";
import { CREDITS, PRO } from "../../../src/config";
import { FEATURES } from "../../../src/features";
import { FEATURE } from "../../lib/features";
import { action, computed, signal } from "../../../lean";
import { HeldSwitch } from "../../components/held";
import { BASE, data, fmt, load, send, show, title } from "../../lib/site";
import { ago } from "../../lib/when";

const AT = "/api/admin/pro";
const PLAN: Record<ProPlan, string> = { day: "1 day", month: `${PRO.days.month} days`, year: "1 year" };
const CARD: Record<ProSold, string> = { credits: "One pack of credits", day: PLAN.day, month: "Monthly", year: "Yearly" };
const ONCE: Record<ProSold, string> = { credits: CARD.credits, day: PLAN.day, month: PLAN.month, year: PLAN.year };
const STATE: Record<ProState, string> = { open: "Not paid", paid: "Paid", asked: "Wants the money back", refunded: "Money sent back", lapsed: "Not paid" };
const SUB: Record<ProSubState, string> = { open: "Not paid", active: "Active", late: "Payment failed", ended: "Ended", asked: "Wants the money back", refunded: "Money sent back", lapsed: "Not paid" };

export default async function proPage() {
  title("Pro");
  data.clear(AT);
  const page = signal(await load<AdminPro>(AT)), draft = signal<ProSale>({ ...page.peek().sale }), sure = signal(false);
  const changed = computed(() => JSON.stringify(draft.value) !== JSON.stringify(page.value.sale)), opens = () => (draft.value.pack.on && !page.value.sale.pack.on) || (draft.value.on && !page.value.sale.on) || (draft.value.sub.on && !page.value.sale.sub.on);
  const set = (p: Partial<ProSale>) => { sure.value = false; save.clear(); draft.value = { ...draft.peek(), ...p }; };
  const save = action(() => send<AdminPro>("/api/admin/pro-sale", draft.peek()), { done: (p) => { data.clear(); page.value = p; draft.value = { ...p.sale }; sure.value = false; } });
  const setSub = (p: Partial<ProSale["sub"]>) => set({ sub: { ...draft.peek().sub, ...p } });
  const setPack = (p: Partial<CreditPack>) => set({ pack: { ...draft.peek().pack, ...p } });
  const did = action((id: string) => send<AdminPro>("/api/admin/pro-done", { id }), { done: (p) => { data.clear(); page.value = p; } });
  const { keys, orders, credits, active, now } = page.peek();
  const ready: [string, string][] = [
    ["Secret key of Stripe", !keys.secret ? "Missing: STRIPE_SECRET_KEY in the secrets of the repository" : keys.live ? "There" : "There, for test payments only"],
    ["Signing secret of the webhook", keys.hook ? "There" : "Missing: STRIPE_WEBHOOK_SECRET in the secrets of the repository"],
  ];
  const Who = ({ name, on, turn, hint }: { name: string; on: () => boolean; turn: (on: boolean) => void; hint: () => string }) => <>
    <h2>{name}</h2>
    <div class="adfind"><span class="adseg" role="group" aria-label={`Who can buy: ${name}`}>
      <button type="button" aria-pressed={() => String(!on())} onClick={() => turn(false)}>Only administrators</button>
      <button type="button" aria-pressed={() => String(on())} onClick={() => turn(true)}>Open to everybody</button>
    </span></div>
    <p class="adlimnote">{hint}</p>
  </>;
  /** Whether one length is sold, beside its price: the pricing table has a column for each that is. */
  const Sold = ({ plan, name, of, turn }: { plan: ProSold; name: string; of: () => ProPrices; turn: (off: ProSold[] | undefined) => void }) => (
    <td><label class="mlpick"><input type="checkbox" aria-label={`Sell ${name}`} checked={() => !of().off?.includes(plan)} onChange={(e: Event) => {
      const on = (e.target as HTMLInputElement).checked, off = (["credits", "day", "month", "year"] as const).filter((p) => (p === plan ? !on : !!of().off?.includes(p)));
      turn(off.length ? off : undefined);
    }} /></label></td>
  );
  /** Why something that is ticked is not there for everybody. */
  const Unseen = ({ plan, of }: { plan: ProSold; of: () => ProPrices & { on: boolean } }) => <>{() => {
    const s = of();
    return !s.off?.includes(plan) && (!s.on ? <small>Only administrators see it, like all of this way to pay</small> : plan === "credits" && !draft.value.pack.on && <small>Only administrators see it until credits are opened below</small>);
  }}</>;
  const Dollars = ({ plan }: { plan: ProSold }) => (
    <tr><td><b>{CARD[plan]}</b><Unseen plan={plan} of={() => draft.value.sub} /></td><td><span class="adlimset"><span translate="no">$</span><input type="number" min="1" step="1" inputmode="numeric" aria-label={`${CARD[plan]}, price`} value={String(draft.peek().sub[plan])} onInput={(e: Event) => setSub({ [plan]: Number((e.target as HTMLInputElement).value) })} /></span></td><Sold plan={plan} name={CARD[plan]} of={() => draft.value.sub} turn={(off) => setSub({ off })} /></tr>
  );
  const Price = ({ plan }: { plan: ProSold }) => (
    <tr><td><b>{ONCE[plan]}</b><Unseen plan={plan} of={() => draft.value} /></td><td><span class="adlimset"><span translate="no">¥</span><input type="number" min="1" step="1" inputmode="numeric" aria-label={`${ONCE[plan]}, price`} value={String(draft.peek()[plan])} onInput={(e: Event) => set({ [plan]: Number((e.target as HTMLInputElement).value) })} /></span></td><Sold plan={plan} name={ONCE[plan]} of={() => draft.value} turn={(off) => set({ off })} /></tr>
  );
  const Num = ({ label, value, min, max, put }: { label: string; value: number; min: number; max?: number; put: (n: number) => void }) => (
    <input type="number" min={String(min)} max={max && String(max)} step="1" inputmode="numeric" aria-label={label} value={String(value)} onInput={(e: Event) => put(Number((e.target as HTMLInputElement).value))} />
  );
  const { pack } = draft.peek();
  show(
    <div class="phead"><h1>Pro and credits</h1><span class="acts"><a class="btn" href={`${BASE}/admin/sponsors?tab=plans`}>Plans without sponsors</a><a class="btn" href="/pricing">See the pricing page</a></span></div>,
    <dl class="adfacts prready">{ready.map(([name, what]) => <div><dt>{name}</dt><dd>{what}</dd></div>)}<div><dt>People with Pro now</dt><dd>{fmt(active)}</dd></div></dl>,
    <HeldSwitch />,
    <Who name="US dollars, by card" on={() => draft.value.sub.on} turn={(on) => setSub({ on })} hint={() => (draft.value.sub.on ? "Everybody with a login can pay this way, except buyers in China" : "Nobody else can buy it this way. Whoever has it already keeps it")} />,
    <div class="adlist"><table class="adlimits adprices"><thead><tr><th>Plan</th><th>Price</th><th>Sold</th></tr></thead><tbody><Dollars plan="credits" /><Dollars plan="day" /><Dollars plan="month" /><Dollars plan="year" /></tbody></table></div>,
    <Who name="Yuan, Alipay or WeChat Pay" on={() => draft.value.on} turn={(on) => set({ on })} hint={() => (draft.value.on ? "Everybody with a login can buy it this way" : "Nobody else can buy it this way. Whoever has it already keeps it")} />,
    <div class="adlist"><table class="adlimits adprices"><thead><tr><th>Plan</th><th>Price</th><th>Sold</th></tr></thead><tbody><Price plan="credits" /><Price plan="day" /><Price plan="month" /><Price plan="year" /></tbody></table></div>,
    <Who name="Credits" on={() => draft.value.pack.on} turn={(on) => setPack({ on })} hint={() => (draft.value.pack.on ? "Everybody can see and buy credits, in each way to pay that is open and has them ticked" : "Nobody else sees credits, and the terms do not name them")} />,
    <p class="adlimnote">{`Taken on their own once a day's uses of a feature are used up. A new number of days is for credits bought from then on: those already bought keep theirs. It can be ${CREDITS.leastDays} to ${CREDITS.mostDays}, because Japan's law on prepaid money asks for more when they last longer than six months`}</p>,
    <div class="adlist"><table class="adlimits adprices"><tbody>
      <tr><td><b>Credits in a pack</b></td><td><span class="adlimset"><Num label="Credits in a pack" value={pack.size} min={1} put={(size) => setPack({ size })} /></span></td></tr>
      <tr><td><b>Most credits at a time</b></td><td><span class="adlimset"><Num label="Most credits at a time" value={pack.most} min={1} put={(most) => setPack({ most })} /></span></td></tr>
      <tr><td><b>Days they last once paid</b></td><td><span class="adlimset"><Num label="Days they last once paid" value={pack.days} min={CREDITS.leastDays} max={CREDITS.mostDays} put={(days) => setPack({ days })} /></span></td></tr>
    </tbody></table></div>,
    <h3>What one use takes</h3>,
    <p class="adlimnote">0: credits do not pay for it</p>,
    <div class="adlist"><table class="adlimits adprices"><thead><tr><th>Feature</th><th>Credits</th></tr></thead><tbody>{FEATURES.map((f: Feature) => (
      <tr><td><b>{FEATURE[f]}</b></td><td><span class="adlimset"><Num label={`${FEATURE[f]}, credits`} value={pack.costs[f]} min={0} put={(n) => setPack({ costs: { ...draft.peek().pack.costs, [f]: n } })} /></span></td></tr>
    ))}</tbody></table></div>,
    <div class="adlimbar">
      {() => (sure.value
        ? <><span>Everybody will be able to pay. Did a payment of your own go through, and one sent back?</span><button type="button" class="primary" disabled={() => save.busy.value} onClick={() => save.run()}>Yes, open it</button><button type="button" onClick={() => { sure.value = false; }}>Cancel</button></>
        : <button type="button" class="primary" disabled={() => !changed.value || save.busy.value} onClick={() => { if (opens()) sure.value = true; else void save.run(); }}>Save</button>)}
      {() => save.error.value && <p class="ferr" role="alert">{save.error.value}</p>}
    </div>,
    <h2>Subscriptions</h2>,
    <>{() => (page.value.subs.length ? <div class="adlist"><table><thead><tr><th>Who</th><th>Plan</th><th>Since</th><th>Paid until</th><th>Status</th><th></th></tr></thead><tbody>{page.value.subs.map((s) => (
      <tr><td>{s.email ? <span translate="no">{s.email}</span> : <span class="meta">Account deleted</span>}</td><td>{`$${s.price} a ${s.plan}`}</td><td>{ago(s.paid)}</td><td translate="no">{s.until && new Date(s.until).toISOString().slice(0, 10)}</td>
        <td>{s.state === "asked" || s.state === "late" ? <span class="chipst u-odd"><i></i>{SUB[s.state]}</span> : s.state === "active" && !s.renews ? "Cancelled, runs out" : SUB[s.state]}</td>
        <td><span class="prdo">{s.stripe && <a class="btn" href={s.stripe}>{s.state === "asked" ? "Refund in Stripe" : "Open in Stripe"}</a>}{s.state === "asked" && <button type="button" class="btn" disabled={() => did.busy.value} onClick={() => did.run(s.id)}>Mark as sent back</button>}</span></td></tr>
    ))}</tbody></table></div> : <p class="meta">Nobody has subscribed yet</p>)}</>,
    <>{() => did.error.value && <p class="ferr" role="alert">{did.error.value}</p>}</>,
    <h2>Paid once</h2>,
    orders.length ? <div class="adlist"><table><thead><tr><th>Who</th><th>Plan</th><th class="n">Price</th><th>Paid</th><th>Status</th><th></th></tr></thead><tbody>{orders.map((o) => (
      <tr><td>{o.email ? <span translate="no">{o.email}</span> : <span class="meta">Account deleted</span>}</td><td>{PLAN[o.plan]}</td><td class="n" translate="no">{`${o.currency === "usd" ? "$" : "¥"}${o.price}`}</td><td>{o.paid && ago(o.paid)}</td>
        <td>{o.state === "asked" ? <span class="chipst u-odd"><i></i>{STATE.asked}</span> : STATE[o.state]}</td><td><span class="prdo">{o.stripe && <a class="btn" href={o.stripe}>{o.state === "asked" ? "Refund in Stripe" : "Open in Stripe"}</a>}</span></td></tr>
    ))}</tbody></table></div> : <p class="meta">Nobody has bought it yet</p>,
    <h2>Credits bought</h2>,
    credits.length ? <div class="adlist"><table><thead><tr><th>Who</th><th class="n">Credits</th><th class="n">Left</th><th class="n">Price</th><th>Paid</th><th>Good until</th><th>Status</th><th></th></tr></thead><tbody>{credits.map((o) => (
      <tr><td>{o.email ? <span translate="no">{o.email}</span> : <span class="meta">Account deleted</span>}</td><td class="n">{fmt(o.credits)}</td><td class="n">{o.email && o.state === "paid" && o.ends > now ? fmt(o.left) : "–"}</td><td class="n" translate="no">{`${o.currency === "usd" ? "$" : "¥"}${o.price}`}</td><td>{ago(o.paid)}</td><td translate="no">{new Date(o.ends).toISOString().slice(0, 10)}</td>
        <td>{o.state === "asked" ? <span class="chipst u-odd"><i></i>{STATE.asked}</span> : o.state === "paid" && o.ends <= now ? "Ended" : STATE[o.state]}</td><td><span class="prdo">{o.stripe && <a class="btn" href={o.stripe}>{o.state === "asked" ? "Refund in Stripe" : "Open in Stripe"}</a>}</span></td></tr>
    ))}</tbody></table></div> : <p class="meta">Nobody has bought credits yet</p>,
  );
}
