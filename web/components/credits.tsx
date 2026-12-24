/** Credits on the account page: how many there are, buying more with a slider, and what was bought. Beside Pro (pro.tsx), which reads the page and hands it over. */
import type { CreditOrder, ProCurrency, ProPage } from "../../src/me";
import { CREDITS, sellsCredits } from "../../src/config";
import { action, signal, type Child, type Signal } from "../../lean";
import { fmt, send } from "../lib/site";
import { me } from "../lib/me";
import { lang } from "../shell/i18n";

const SIGN: Record<ProCurrency, string> = { cny: "¥", usd: "$" };
const day = (at: number) => new Date(at).toLocaleDateString("sv-SE");

export function CreditsPart({ page, way, came, moved }: { page: Signal<ProPage | null>; way: Signal<"usd" | "yuan">; came: () => Child; moved: (p: ProPage) => void }) {
  const sure = signal<string | null>(null), first = Number(new URLSearchParams(location.search).get("credits")) || 0;
  // led here from the prices: shown once it is drawn, and not again when something in it changes
  let led = location.hash === "#credits";
  const buy = action(async (credits: number, pay: "usd" | "yuan") => {
    const { url } = await send<{ url: string }>("/api/account/pro-credits", { credits, pay, lang });
    location.href = url;
    // the button stays busy until the browser has left
    await new Promise((r) => setTimeout(r, 8000));
  });
  const back = action((id: string) => send<ProPage>("/api/account/pro-credits-back", { id }, { clears: ["/api/account/pro"] }), { done: (p) => { sure.value = null; moved(p); } });
  const chosen = signal(first);

  const Order = ({ o }: { o: CreditOrder }) => (
    <div class="setrow">
      <span><span>{`${fmt(o.credits)} credits`}</span><small>{`Paid ${SIGN[o.currency]}${o.price} on ${day(o.paid)}`}</small>{o.back !== null && <small>{`Money back until ${day(o.back)}, as long as none of these is spent`}</small>}</span>
      {o.state === "asked" ? <span class="meta">The money is on its way back</span> : o.state === "refunded" ? <span class="meta">Money sent back</span>
        : o.ends <= Date.now() ? <span class="meta">{`Ended on ${day(o.ends)}`}</span>
        : <>{() => (sure.value === o.id
          ? <span class="setacts"><button type="button" class="danger" disabled={() => back.busy.value} onClick={() => back.run(o.id)}>Yes, send it back</button><button type="button" onClick={() => { sure.value = null; back.clear(); }}>Keep it</button></span>
          : <span class="setacts">{o.back !== null && <button type="button" class="quiet" onClick={() => { back.clear(); sure.value = o.id; }}>Ask for the money back</button>}<span class="meta">{o.left ? `${fmt(o.left)} left until ${day(o.ends)}` : "All spent"}</span></span>)}</>}
    </div>
  );

  return <>{() => {
    const p = page.value, offer = p?.offer, sells = (["usd", "yuan"] as const).filter((w) => { const s = w === "usd" ? offer?.sub : offer?.once; return s && sellsCredits(s); });
    if (!p || !(sells.length || p.credits.orders.length)) return null;
    return (
      <section class="set" id="credits" ref={(el: HTMLElement) => { if (led) requestAnimationFrame(() => el.scrollIntoView()); led = false; }}>
        <div class="setname"><h2>Credits</h2><p>Used on their own once a day's uses of a feature are used up</p>{sells.length > 0 && <p><a href="/pricing#credits">What one use takes</a></p>}</div>
        <div>
          <div class="setrow"><span>{p.credits.left ? `${fmt(p.credits.left)} credits left` : "No credits left"}{() => me.value.user?.admin && !me.value.user.held && <small>Administrators spend none</small>}</span></div>
          {came}
          {sells.length > 0 && <>{() => {
            const pay = sells.includes(way.value) ? way.value : sells[0], s = pay === "usd" ? offer!.sub! : offer!.once!, { size, most } = offer!.pack;
            const fit = (x: number) => Math.min(most, Math.max(size, Math.round((x || 3 * size) / size) * size)), n = () => fit(chosen.value), cost = () => `${SIGN[pay === "usd" ? "usd" : "cny"]}${(n() / size) * s.credits}`;
            return <>
              {sells.length > 1 && <div class="adseg prways" role="group" aria-label="How to pay">
                <button type="button" aria-pressed={String(pay === "usd")} onClick={() => { buy.clear(); way.value = "usd"; }}>US dollars, by card</button>
                <button type="button" aria-pressed={String(pay === "yuan")} onClick={() => { buy.clear(); way.value = "yuan"; }}>Yuan, Alipay or WeChat Pay</button>
              </div>}
              {pay === "usd" && <p class="meta">Taxes are included. Not for buyers in China</p>}
              {!(s.open && offer!.pack.on) && <p class="meta">Only administrators can buy it for now</p>}
              <div class="setrow crbuy"><span><span>{() => `${fmt(n())} credits`}</span><small>{`Good for ${CREDITS.days} days, paid once`}</small></span>
                <span class="setacts prbuy"><b translate="no">{cost}</b><button type="button" class="primary" disabled={() => buy.busy.value} onClick={() => buy.run(n(), pay)}>Buy credits</button></span></div>
              <input type="range" class="crslide" aria-label="How many credits" min={String(size)} max={String(most)} step={String(size)} value={String(fit(chosen.peek()))} aria-valuetext={() => `${fmt(n())} credits, ${cost()}`} onInput={(e: Event) => { chosen.value = Number((e.target as HTMLInputElement).value); }} />
            </>;
          }}</>}
          {() => buy.error.value && <p class="ferr" role="alert">{buy.error.value}</p>}
          {p.credits.orders.map((o) => <Order o={o} />)}
          {() => back.error.value && <p class="ferr" role="alert">{back.error.value}</p>}
        </div>
      </section>
    );
  }}</>;
}
