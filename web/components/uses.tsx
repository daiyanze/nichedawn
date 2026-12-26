/** What a login gives and how much of it is left today: on the account page, as a ring in the rail, above a page with a limit, and once as a welcome. */
import type { Feature, UsesToday } from "../../src/me";
import { onMount, signal } from "../../lean";
import { FEATURE } from "../lib/features";
import { hour, place, readUses, unread, uses } from "../lib/left";
import { me, over } from "../lib/me";
import { BASE, fmt, kept } from "../lib/site";
import { byLeft, creditsAt, inCredits, isLow, leftAt, PAGE, shareLeft } from "../lib/uses";

/** "2027-01-02 14:05" on the reader's own clock and calendar. */
const clockDay = (at: number) => `${new Date(at).toLocaleDateString("sv-SE")} ${hour(at)}`;

/** A feature's name, as a link to the page it is used on. */
export const Name = ({ id }: { id: Feature }) => (PAGE[id] ? <a href={BASE + (PAGE[id] === "/" ? "" : PAGE[id])}>{FEATURE[id]}</a> : <span>{FEATURE[id]}</span>);

/** Whether there are enough credits for one more use. */
const canPay = (u: UsesToday, f: Feature) => { const c = creditsAt(u, f); return !!c && c.left >= c.cost; };

/** For an administrator, whom nothing stops and who spends no credits: what they used, beside what other people get. Never "used up". */
const Free = ({ u }: { u: UsesToday }) => (
  <>
    <table class="lefts">
      <tbody>
        {byLeft(u.features).limited.map((l) => (
          <tr>
            <th scope="row"><Name id={l.id} /></th>
            <td class="n">{`${fmt(u.features.find((f) => f.id === l.id)!.used)} used`}</td>
            <td class="n meta">{`others get ${fmt(l.limit)}`}</td>
          </tr>
        ))}
      </tbody>
    </table>
    {u.credits.left > 0 && <div class="setrow"><span><span>{`${fmt(u.credits.left)} credits left`}</span><small>Administrators spend none</small></span></div>}
  </>
);

const Rows = ({ u }: { u: UsesToday }) => {
  const { limited, free } = byLeft(u.features);
  if (u.admin && limited.length) return <Free u={u} />;
  if (!limited.length && !u.past) return <div class="setrow"><span>Nothing is limited at the moment</span></div>;
  return (
    <>
      {u.past && <div class="setrow"><span><span>Everything else</span></span>{me.peek().sold ? <a class="btn" href="/pricing">Get Pro</a> : <span class="meta">Needs Pro</span>}</div>}
      {limited.length > 0 && <table class="lefts">
        <tbody>
          {limited.map((l) => (
            <tr class={{ out: !l.left, low: isLow(l) }}>
              <th scope="row"><Name id={l.id} /></th>
              <td class="bar" aria-hidden="true"><span class="meter"><i style={`width:${(100 * l.left) / l.limit}%`}></i></span></td>
              <td class="n">{l.left ? `${fmt(l.left)} left` : u.inForce && canPay(u, l.id) ? `${inCredits(u.credits.costs[l.id])} each` : "Used up"}</td>
              <td class="n meta">{`of ${fmt(l.limit)}`}</td>
            </tr>
          ))}
        </tbody>
      </table>}
      {u.credits.left > 0 && <div class="setrow"><span><span>{`${fmt(u.credits.left)} credits left`}</span><small>{`Used once a day's uses are used up. ${fmt(u.credits.next)} of them end on ${new Date(u.credits.ends!).toLocaleDateString("sv-SE")}`}</small></span></div>}
      {free.length > 0 && <div class="setrow leftfree"><span>{free.map((id) => <Name id={id} />)}</span><span class="meta">No limit</span></div>}
    </>
  );
};

/** Beside the numbers: when they come back, and what to know when they do not stop this person. */
const About = ({ u }: { u: UsesToday }) => u.past ? <p>Your free trial is over</p> : !byLeft(u.features).limited.length ? null : u.admin ? <p>Administrators have no limits and spend no credits: you can always go on. To try what other people get, turn on <a href="/app/admin/pro">real charges</a></p> : (
  <>
    <p>{`All of it comes back at ${hour(u.resets)}, your time`}</p>
    {!u.inForce && <p>These are the planned limits. Uses are only counted for now, and nobody is stopped</p>}
    {u.trial ? <p>{`The limits of Pro until ${clockDay(u.trial)}. ${u.pay ? "After that you need Pro" : "Then those of a free account"}`}</p> : null}
    {u.pro ? <p>These are the limits of Pro</p> : me.peek().sold && <p><a href="/pricing">See what Pro gives</a></p>}
  </>
);

/** On the account page. */
export function UsesLeft() {
  void readUses();
  let here!: HTMLElement;
  onMount(() => { if (location.hash === "#uses") here.scrollIntoView(); });
  return (
    <section class="set" id="uses" ref={(el: HTMLElement) => { here = el; }}>
      <div class="setname"><h2>{() => (uses.value?.admin ? "Used today" : "Left today")}</h2>{() => uses.value && <About u={uses.value} />}</div>
      <div>{() => (uses.value ? <Rows u={uses.value} /> : unread.value ? <p class="ferr" role="alert">Could not read this. Open the page again</p> : <p class="meta">Loading</p>)}</div>
    </section>
  );
}

/** Beside the name in the rail: a ring, as full as the day's uses are. A press opens what is left of each feature. */
export function RailLeft() {
  let btn!: HTMLButtonElement;
  const pop = (
    <div class="leftpop" id="leftpop" popover="auto" role="dialog" aria-label="Left today" onClick={(e: Event) => { if ((e.target as Element).closest("a")) pop.hidePopover(); }}>
      {() => uses.value && <><h2>{uses.value.admin ? "Used today" : "Left today"}</h2><Rows u={uses.value} /><div class="meta"><About u={uses.value} /></div></>}
    </div>
  ) as HTMLElement;
  pop.addEventListener("beforetoggle", (e) => {
    if ((e as ToggleEvent).newState !== "open") return;
    const r = btn.parentElement!.getBoundingClientRect();
    pop.style.left = `${r.left}px`;
    pop.style.bottom = `${innerHeight - r.top + 6}px`;
    pop.style.maxHeight = `${r.top - 20}px`;
    void readUses();
  });
  const share = () => (uses.value ? shareLeft(uses.value) : 1);
  return (
    <>
      <button type="button" class={() => `leftbtn${share() <= 0.2 ? " low" : ""}`} hidden={() => !uses.value} aria-label="Left today" title="See what you have left today" ref={(el: HTMLButtonElement) => { btn = el; el.popoverTargetElement = pop; }}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5" /><circle class="on" cx="10" cy="10" r="7.5" pathLength="100" stroke-dasharray={() => `${100 * share()} 100`} /></svg>
      </button>
      {pop}
    </>
  );
}

/** Above a page whose use is limited: how much of it is left. */
export const PageLeft = () => <>{() => {
  const u = uses.value, here = u && !over.value ? leftAt(place.value, u) : [];
  return here.length > 0 && (
    <p class="pageleft">{here.map((l) => (
      <span class={{ out: !l.left, low: isLow(l) }}>{FEATURE[l.id]} <b>{l.left ? `${fmt(l.left)} of ${fmt(l.limit)} left today` : canPay(u!, l.id) ? `${inCredits(u!.credits.costs[l.id])} each, ${fmt(u!.credits.left)} left` : `Used up, back at ${hour(u!.resets)}`}</b></span>
    ))}</p>
  );
}}</>;

/** Once on each device, after the first login: what this person can do now, and how often. */
export function Welcome() {
  const read = signal(!!kept.get("hello"));
  const close = () => { kept.set("hello", "1"); read.value = true; };
  return <>{() => {
    const u = uses.value;
    if (read.value || !u?.inForce || u.past || over.value || place.value.startsWith("/admin")) return null;
    const { limited, free } = byLeft(FRESH(u));
    if (!limited.length) return null;
    return (
      <section class="hello" aria-labelledby="hello">
        <h2 id="hello">You are logged in. This is what you can do</h2>
        <div class="hellocols">
          {free.length > 0 && <div><h3>As often as you like</h3><ul>{free.map((id) => <li><Name id={id} /></li>)}</ul></div>}
          <div><h3>{u.trial ? `The limits of Pro until ${clockDay(u.trial)}` : "A number of times a day"}</h3><ul class="counted">{limited.map((l) => <li><Name id={l.id} /><b>{`${fmt(l.limit)} a day`}{u.trial && l.after !== undefined && l.after !== l.limit && <small>{l.after === 0 ? "then closed" : `then ${fmt(l.after!)}`}</small>}</b></li>)}</ul></div>
        </div>
        <p class="meta">{`The counts start again every day at ${hour(u.resets)}, your time. What is left always shows in the ring beside your name in the sidebar`}</p>
        {u.pay && <p class="meta">After the trial you need Pro to go on. Nothing is charged by itself</p>}
        {u.admin && <p class="meta">Administrators have no limits. This is what other people with a login see</p>}
        <button type="button" class="primary" onClick={close}>Got it</button>
      </section>
    );
  }}</>;
}
/** The limits as they are at the start of a day, the tightest first. */
const FRESH = (u: UsesToday) => u.features.map((f) => ({ ...f, used: 0 })).sort((a, b) => (a.limit ?? 0) - (b.limit ?? 0));
