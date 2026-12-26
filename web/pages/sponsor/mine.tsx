/** /sponsor/mine: a sponsor's own page. How it stands, what to do next, and views and clicks by the day. ?id= is the one open. */
import { SPONSOR } from "../../../src/config";
import { addDays, answerBy, between, dayOf, dayWords, PLACES } from "../../../src/places";
import type { MySponsorships, Sponsorship, SponsorStep } from "../../../src/me";
import { action, computed, Html, setQuery, signal, type PageCtx } from "../../../lean";
import { bars } from "../../components/bars";
import { LoginForm } from "../../components/login";
import { SponsorLine } from "../../components/sponsor";
import { Bar, PLACE, Places } from "../../components/sponsorform";
import { me } from "../../lib/me";
import { readForm, readMine } from "../../lib/sponsor";
import { BASE, data, send, show, title } from "../../lib/site";
import { lang } from "../../shell/i18n";

const APPLY = `${BASE}/sponsor/apply`;
export const STEP: Record<SponsorStep, string> = {
  asked: "Asked for", "change-asked": "We asked for a change", edited: "Changed by you", approved: "Approved", paid: "Paid", declined: "Not taken", lapsed: "Place given back", cancelled: "Cancelled by you", stopped: "Taken down",
  "refund-asked": "Money asked back", refunded: "Money sent back", "words-sent": "New text sent", "words-ok": "New text taken", "words-no": "New text not taken", longer: "Shown longer",
};
const n = (v: number) => v.toLocaleString("en-US");

export default async function minePage(ctx: PageCtx) {
  title("My sponsorships");
  // closed: there is nothing to log in to either, but whoever has one still gets to it
  const user = me.peek().user, form = user ? null : await readForm();
  if (!user) return show(<Bar on="mine" trial={form!.trial} />, <div class="spologin"><LoginForm heading="Log in to see your sponsorships" lede="With the address you used when you applied" /></div>);
  const page = signal<MySponsorships>(await readMine()), picked = signal(ctx.query.get("id")), today = page.peek().today;
  const one = computed(() => page.value.list.find((s) => s.id === picked.value) ?? page.value.list[0] ?? null), day = (d: string) => dayWords(d, "en", today), at = (ms: number) => day(dayOf(ms));
  const pick = (id: string) => { picked.value = id; setQuery({ id }); };

  const head = (s: Sponsorship): string => {
    const left = between(today, s.ends) + 1;
    switch (s.state) {
      case "open": return `is with us, we answer by ${at(answerBy(s.since))}`;
      case "ask": return "needs a change from you";
      case "approved": return `is approved, please pay by ${at(s.due!)}`;
      case "paid": return s.start > today ? `is booked and starts on ${day(s.start)}` : left > 1 ? `is up, ${left} days to go` : left === 1 ? "is up, today is the last day" : `was shown until ${day(s.ends)}`;
      case "declined": return "was not taken";
      case "lapsed": return "has lost its place";
      case "cancelled": return "was cancelled";
      case "stopped": return s.refund === "asked" ? "is down, your money is on its way" : s.refund === "done" ? "is down, your money was sent back" : "was taken down";
    }
  };
  const under = (s: Sponsorship): string | null => ({
    open: "Your place is kept. There is nothing to pay yet, and you can still change everything", ask: `Your place stays yours for ${SPONSOR.askDays} days from our mail`, approved: "Your place is kept until then. Once paid it goes up by itself on its first day", paid: null, declined: "Nothing was charged",
    lapsed: "We did not hear from you in time. Nothing was charged, and your text is still here", cancelled: "Nothing was charged", stopped: null,
  })[s.state];

  const One = ({ s }: { s: Sponsorship }) => {
    const sure = signal<"cancel" | "refund" | null>(null), act = action((what: "cancel" | "refund") => send<MySponsorships>(`/api/sponsor/${what}`, { id: s.id, lang }), { done: (p) => { data.clear(); page.value = p; } });
    const running = s.state === "paid" && s.start <= today && s.ends >= today, over = s.state === "paid" && s.ends < today, back = s.state === "paid" && today <= addDays(s.start, SPONSOR.refundDays - 1);
    // asked again already, or long before the end: no need to offer it
    const goOn = over || (running && between(today, s.ends) <= 14) || ["declined", "lapsed", "cancelled"].includes(s.state);
    const upTo = s.ends < today ? s.ends : today, days = Array.from({ length: Math.max(0, between(s.start, upTo) + 1) }, (_, i) => addDays(s.start, i)).slice(-31), sum = (p: string | null, k: "views" | "clicks") => s.counts.reduce((x, c) => x + (p === null || c.place === p ? c[k] : 0), 0);
    const line = (w: Parameters<typeof SponsorLine>[0]["w"]) => <div class="sporow"><SponsorLine w={w} l={lang} /></div>;
    return (
      <>
        <div class="spohead">
          <h1><span translate="no">{s.name}</span> <span>{head(s)}</span></h1>
          {under(s) && <p>{under(s)}</p>}
          {s.said && <><p class="meta">{s.state === "ask" ? "What we ask you to change" : "What we wrote to you"}</p><blockquote class="adquote" translate="no">{s.said}</blockquote></>}
          <p class="acts">
            {s.state === "approved" && s.pay && <a class="btn primary" href={s.pay}>{`Pay $${s.price}`}</a>}
            {(s.state === "ask" || s.state === "open") && <a class={s.state === "ask" ? "btn primary" : "btn"} href={`${APPLY}?edit=${s.id}`}>Change it</a>}
            {goOn && <a class="btn primary" href={`${APPLY}?again=${s.id}`}>{s.state === "paid" ? `Go on for ${SPONSOR.days} days` : "Ask again"}</a>}
            {(s.state === "approved" || (s.state === "paid" && !over)) && <a class="btn" href={`${APPLY}?words=${s.id}`}>Change the text</a>}
            {s.receipt && <a class="btn" href={s.receipt}>Receipt</a>}
            {(s.state === "open" || s.state === "ask" || s.state === "approved") && <button type="button" onClick={() => { sure.value = "cancel"; }}>Cancel it</button>}
            {back && <button type="button" onClick={() => { sure.value = "refund"; }}>Ask for the money back</button>}
          </p>
          {() => sure.value && (
            <div class="sposure" role="alert">
              <p>{sure.value === "cancel" ? "Your place goes to whoever asks next" : `It comes down at once, and you get the whole $${s.price} back to the card you paid with`}</p>
              <p class="acts"><button type="button" class="danger" disabled={() => act.busy.value} onClick={() => act.run(sure.peek()!)}>{sure.value === "cancel" ? "Yes, cancel it" : "Yes, take it down and send the money back"}</button><button type="button" onClick={() => { sure.value = null; }}>{sure.value === "cancel" ? "Leave it as it is" : "Leave it up"}</button></p>
            </div>
          )}
          {() => act.error.value && <p class="ferr" role="alert">{act.error.value}</p>}
        </div>
        <dl class="spofacts">
          <div><dt>Where</dt><dd><Places of={s.places} /></dd></div>
          <div><dt>When</dt><dd>{`${day(s.start)} to ${day(s.ends)}`}</dd></div>
          <div><dt>Price</dt><dd>{`$${s.price}`}</dd></div>
        </dl>
        <section><h2>{s.next ? "What is shown now" : "What it says"}</h2>{line(s)}{s.next && <><h2>The new text, we are looking at it</h2>{line(s.next)}</>}</section>
        {s.state === "paid" && s.start <= today || s.counts.length ? (
          <div class="spostats">
            <section><h2>Views by the day</h2><figure class="adbars"><Html html={bars(days.map((d) => ({ at: d.slice(5), n: s.counts.reduce((x, c) => x + (c.day === d ? c.views : 0), 0) })), 560, 140)} /></figure></section>
            <section><h2>By place</h2>
              <table><thead><tr><th>Place</th><th class="n">Times shown</th><th class="n">Clicks</th></tr></thead><tbody>
                {PLACES.filter((p) => s.places.includes(p)).map((p) => <tr><td>{PLACE[p].name}</td><td class="n">{p === "github" ? "" : n(sum(p, "views"))}</td><td class="n">{n(sum(p, "clicks"))}</td></tr>)}
                {s.places.length > 1 && <tr><td><b>Together</b></td><td class="n"><b>{n(sum(null, "views"))}</b></td><td class="n"><b>{n(sum(null, "clicks"))}</b></td></tr>}
              </tbody></table>
              <p class="meta">A view counts once half of it has been in sight for a second. We do not record who it was, and people whose plan hides sponsors are not counted</p>
              {s.places.includes("github") && <p class="meta">On the GitHub page we can count clicks, but not how often it was shown</p>}
            </section>
          </div>
        ) : null}
        <section><h2>What has happened</h2><ul class="spolog">{s.log.map((l) => <li><span class="meta">{at(l.at)}</span><span>{STEP[l.what]}</span></li>)}</ul></section>
      </>
    );
  };

  show(
    <Bar on="mine" />,
    <div class="spo spomine">
      {() => (one.value ? <One s={one.value} /> : <div class="spodone"><h1>You have no sponsorship yet</h1><p>Choose a place, see how it looks, and send it when you like it</p><p class="acts"><a class="btn primary" href={APPLY}>Choose a place</a></p></div>)}
      {() => { const rest = page.value.list.filter((s) => s !== one.value); return rest.length > 0 && <section><h2>Your other sponsorships</h2><ul class="spolog">{rest.map((s) => <li><span class="meta">{at(s.at)}</span><span><button type="button" class="linkbtn" onClick={() => pick(s.id)}><span translate="no">{s.name}</span></button> <span>{head(s)}</span></span></li>)}</ul></section>; }}
      {() => page.value.wish && <p class="meta">We write to you when the scheduled mail opens</p>}
      {() => one.value && <p class="meta"><span>Questions? Write to</span> <a href={`mailto:${SPONSOR.contact}`} translate="no">{SPONSOR.contact}</a></p>}
    </div>,
  );
}
