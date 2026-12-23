/** What a login gives and how much of it is left today: on the account page, at the foot of the rail, above a page with a limit, and once as a welcome. */
import type { Feature, UsesToday } from "../../src/me";
import { onMount, signal } from "../../lean";
import { FEATURE } from "../lib/features";
import { hour, place, readUses, unread, uses } from "../lib/left";
import { over } from "../lib/me";
import { BASE, fmt, kept } from "../lib/site";
import { byLeft, isLow, leftAt, PAGE } from "../lib/uses";

/** A feature's name, as a link to the page it is used on. */
export const Name = ({ id }: { id: Feature }) => (PAGE[id] ? <a href={BASE + (PAGE[id] === "/" ? "" : PAGE[id])}>{FEATURE[id]}</a> : <span>{FEATURE[id]}</span>);

const Rows = ({ u }: { u: UsesToday }) => {
  const { limited, free } = byLeft(u.features);
  if (!limited.length) return <div class="setrow"><span>Nothing is limited at the moment</span></div>;
  return (
    <>
      <table class="lefts">
        <tbody>
          {limited.map((l) => (
            <tr class={{ out: !l.left, low: isLow(l) }}>
              <th scope="row"><Name id={l.id} /></th>
              <td class="bar" aria-hidden="true"><span class="meter"><i style={`width:${(100 * l.left) / l.limit}%`}></i></span></td>
              <td class="n">{l.left ? `${fmt(l.left)} left` : "Used up"}</td>
              <td class="n meta">{`of ${fmt(l.limit)}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {free.length > 0 && <div class="setrow leftfree"><span>{free.map((id) => <Name id={id} />)}</span><span class="meta">No limit</span></div>}
    </>
  );
};

/** Beside the numbers: when they come back, and what to know when they do not stop this person. */
const About = ({ u }: { u: UsesToday }) => !byLeft(u.features).limited.length ? null : (
  <>
    <p>{`All of it comes back at ${hour(u.resets)}, your time`}</p>
    {!u.inForce && <p>These are the planned limits. Uses are only counted for now, and nobody is stopped</p>}
    {u.admin && <p>Administrators have no limits. This is what other people with a login see</p>}
  </>
);

/** On the account page. */
export function UsesLeft() {
  void readUses();
  let here!: HTMLElement;
  onMount(() => { if (location.hash === "#uses") here.scrollIntoView(); });
  return (
    <section class="set" id="uses" ref={(el: HTMLElement) => { here = el; }}>
      <div class="setname"><h2>Left today</h2>{() => uses.value && <About u={uses.value} />}</div>
      <div>{() => (uses.value ? <Rows u={uses.value} /> : unread.value ? <p class="ferr" role="alert">Could not read this. Open the page again</p> : <p class="meta">Loading</p>)}</div>
    </section>
  );
}

/** At the foot of the rail: the feature nearest to its limit. A press opens all of them. */
export function RailLeft() {
  let btn!: HTMLButtonElement;
  const pop = (
    <div class="leftpop" id="leftpop" popover="auto" role="dialog" aria-label="Left today" onClick={(e: Event) => { if ((e.target as Element).closest("a")) pop.hidePopover(); }}>
      {() => uses.value && <><h2>Left today</h2><Rows u={uses.value} /><div class="meta"><About u={uses.value} /></div></>}
    </div>
  ) as HTMLElement;
  pop.addEventListener("beforetoggle", (e) => {
    if ((e as ToggleEvent).newState !== "open") return;
    const r = btn.getBoundingClientRect();
    pop.style.left = `${r.left}px`;
    pop.style.bottom = `${innerHeight - r.top + 6}px`;
    pop.style.maxHeight = `${r.top - 20}px`;
    void readUses();
  });
  const Row = () => {
    const u = uses.value!, first = u.admin ? undefined : byLeft(u.features).limited[0];
    return (
      <>
        <span class="leftline"><span>{first ? FEATURE[first.id] : "Left today"}</span><span class="n">{!first ? "No limit" : first.left ? `${fmt(first.left)} of ${fmt(first.limit)} left` : "Used up"}</span></span>
        {first && <span class="meter" aria-hidden="true"><i style={`width:${(100 * first.left) / first.limit}%`}></i></span>}
      </>
    );
  };
  const tone = () => { const u = uses.value, l = u && !u.admin ? byLeft(u.features).limited[0] : null; return `leftbtn${l && !l.left ? " out" : l && isLow(l) ? " low" : ""}`; };
  return (
    <>
      <button type="button" class={tone} hidden={() => !uses.value} title="See what you have left today" ref={(el: HTMLButtonElement) => { btn = el; el.popoverTargetElement = pop; }}>{() => uses.value && <Row />}</button>
      {pop}
    </>
  );
}

/** Above a page whose use is limited: how much of it is left. */
export const PageLeft = () => <>{() => {
  const u = uses.value, here = u && !over.value ? leftAt(place.value, u) : [];
  return here.length > 0 && (
    <p class="pageleft">{here.map((l) => (
      <span class={{ out: !l.left, low: isLow(l) }}>{FEATURE[l.id]} <b>{l.left ? `${fmt(l.left)} of ${fmt(l.limit)} left today` : `Used up, back at ${hour(u!.resets)}`}</b></span>
    ))}</p>
  );
}}</>;

/** Once on each device, after the first login: what this person can do now, and how often. */
export function Welcome() {
  const read = signal(!!kept.get("hello"));
  const close = () => { kept.set("hello", "1"); read.value = true; };
  return <>{() => {
    const u = uses.value;
    if (read.value || !u?.inForce || over.value || place.value.startsWith("/admin")) return null;
    const { limited, free } = byLeft(FRESH(u));
    if (!limited.length) return null;
    return (
      <section class="hello" aria-labelledby="hello">
        <h2 id="hello">You are logged in. This is what you can do</h2>
        <div class="hellocols">
          {free.length > 0 && <div><h3>As often as you like</h3><ul>{free.map((id) => <li><Name id={id} /></li>)}</ul></div>}
          <div><h3>A number of times a day</h3><ul class="counted">{limited.map((l) => <li><Name id={l.id} /><b>{`${fmt(l.limit)} a day`}</b></li>)}</ul></div>
        </div>
        <p class="meta">{`The counts start again every day at ${hour(u.resets)}, your time. What is left always shows above your name in the sidebar`}</p>
        {u.admin && <p class="meta">Administrators have no limits. This is what other people with a login see</p>}
        <button type="button" class="primary" onClick={close}>Got it</button>
      </section>
    );
  }}</>;
}
/** The limits as they are at the start of a day, the tightest first. */
const FRESH = (u: UsesToday) => u.features.map((f) => ({ ...f, used: 0 })).sort((a, b) => (a.limit ?? 0) - (b.limit ?? 0));
