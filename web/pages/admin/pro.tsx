/** /admin/pro: is Pro sold and for how much, what is missing before it can be, and who bought it. */
import type { AdminPro, ProPlan, ProSale, ProState } from "../../../src/me";
import { PRO } from "../../../src/config";
import { action, computed, signal } from "../../../lean";
import { data, fmt, load, send, show, title } from "../../lib/site";
import { ago } from "../../lib/when";

const AT = "/api/admin/pro";
const PLAN: Record<ProPlan, string> = { day: "1 day", month: `${PRO.days.month} days`, year: "1 year" };
const STATE: Record<ProState, string> = { open: "Not paid", paid: "Paid", asked: "Wants the money back", refunded: "Money sent back", lapsed: "Not paid" };

export default async function proPage() {
  title("Pro");
  data.clear(AT);
  const page = signal(await load<AdminPro>(AT)), draft = signal<ProSale>({ ...page.peek().sale }), sure = signal(false);
  const changed = computed(() => JSON.stringify(draft.value) !== JSON.stringify(page.value.sale)), opens = () => draft.value.on && !page.value.sale.on;
  const set = (p: Partial<ProSale>) => { sure.value = false; save.clear(); draft.value = { ...draft.peek(), ...p }; };
  const save = action(() => send<AdminPro>("/api/admin/pro-sale", draft.peek()), { done: (p) => { data.clear(); page.value = p; draft.value = { ...p.sale }; sure.value = false; } });
  const { keys, orders, active } = page.peek();
  const ready: [string, string][] = [
    ["Secret key of Stripe", !keys.secret ? "Missing: STRIPE_SECRET_KEY in the secrets of the repository" : keys.live ? "There" : "There, for test payments only"],
    ["Signing secret of the webhook", keys.hook ? "There" : "Missing: STRIPE_WEBHOOK_SECRET in the secrets of the repository"],
  ];
  const Price = ({ plan }: { plan: ProPlan }) => (
    <tr><td><b>{PLAN[plan]}</b></td><td><span class="adlimset"><span translate="no">¥</span><input type="number" min="1" step="1" inputmode="numeric" aria-label={`${PLAN[plan]}, price`} value={String(draft.peek()[plan])} onInput={(e: Event) => set({ [plan]: Number((e.target as HTMLInputElement).value) })} /></span></td></tr>
  );
  show(
    <div class="phead"><h1>Pro</h1><a class="btn" href="/pricing">See the pricing page</a></div>,
    <div class="adfind"><span class="adseg" role="group" aria-label="Who can buy Pro">
      <button type="button" aria-pressed={() => String(!draft.value.on)} onClick={() => set({ on: false })}>Only administrators</button>
      <button type="button" aria-pressed={() => String(draft.value.on)} onClick={() => set({ on: true })}>Open to everybody</button>
    </span></div>,
    <p class="adlimnote">{() => (draft.value.on ? "Everybody with a login can buy Pro, and the pricing page is public" : "Nobody else can buy Pro or open the pricing page. Whoever has it already keeps it")}</p>,
    <dl class="adfacts prready">{ready.map(([name, what]) => <div><dt>{name}</dt><dd>{what}</dd></div>)}<div><dt>People with Pro now</dt><dd>{fmt(active)}</dd></div></dl>,
    <div class="adlist"><table class="adlimits adprices"><thead><tr><th>Plan</th><th>Price</th></tr></thead><tbody><Price plan="day" /><Price plan="month" /><Price plan="year" /></tbody></table></div>,
    <div class="adlimbar">
      {() => (sure.value
        ? <><span>Everybody will be able to pay. Did a payment of your own go through, and one sent back?</span><button type="button" class="primary" disabled={() => save.busy.value} onClick={() => save.run()}>Yes, open it</button><button type="button" onClick={() => { sure.value = false; }}>Cancel</button></>
        : <button type="button" class="primary" disabled={() => !changed.value || save.busy.value} onClick={() => { if (opens()) sure.value = true; else void save.run(); }}>Save</button>)}
      {() => save.error.value && <p class="ferr" role="alert">{save.error.value}</p>}
    </div>,
    <h2>Orders</h2>,
    orders.length ? <div class="adlist"><table><thead><tr><th>Who</th><th>Plan</th><th class="n">Price</th><th>Paid</th><th>Status</th><th></th></tr></thead><tbody>{orders.map((o) => (
      <tr><td>{o.email ? <span translate="no">{o.email}</span> : <span class="meta">Account deleted</span>}</td><td>{PLAN[o.plan]}</td><td class="n" translate="no">{`¥${o.price}`}</td><td>{o.paid && ago(o.paid)}</td>
        <td>{o.state === "asked" ? <span class="chipst u-odd"><i></i>{STATE.asked}</span> : STATE[o.state]}</td><td>{o.stripe && <a href={o.stripe}>Open in Stripe</a>}</td></tr>
    ))}</tbody></table></div> : <p class="meta">Nobody has bought it yet</p>,
  );
}
