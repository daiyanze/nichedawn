/** On the account page: how much of each feature is left today, and when the day's uses come back. */
import type { UsesToday } from "../../src/me";
import { listen, onMount, signal } from "../../lean";
import { FEATURE } from "../lib/features";
import { data, fmt, load } from "../lib/site";
import { byLeft } from "../lib/uses";

const USES = "/api/account/uses";

export function UsesLeft() {
  const uses = signal<UsesToday | null>(null), failed = signal(false);
  // asked anew each time: the counts move with every page opened, in this tab or another
  const read = async () => {
    data.clear(USES);
    try { uses.value = await load<UsesToday>(USES, { signal: null }); failed.value = false; } catch { failed.value = !uses.peek(); }
  };
  void read();
  listen(document, "visibilitychange", () => { if (!document.hidden) void read(); });
  let here!: HTMLElement;
  onMount(() => { if (location.hash === "#uses") here.scrollIntoView(); });

  const Rows = ({ u }: { u: UsesToday }) => {
    const { limited, free } = byLeft(u.features);
    if (!limited.length) return <div class="setrow"><span>Nothing is limited at the moment</span></div>;
    return (
      <>
        <table class="lefts">
          <tbody>
            {limited.map(({ id, limit, left }) => (
              <tr class={{ out: !left, low: left > 0 && left <= limit / 5 }}>
                <th scope="row">{FEATURE[id]}</th>
                <td class="bar" aria-hidden="true"><span class="meter"><i style={`width:${(100 * left) / limit}%`}></i></span></td>
                <td class="n">{left ? `${fmt(left)} left` : "Used up"}</td>
                <td class="n meta">{`of ${fmt(limit)}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {free.length > 0 && <div class="setrow leftfree"><span>{free.map((id) => <span>{FEATURE[id]}</span>)}</span><span class="meta">No limit</span></div>}
      </>
    );
  };
  /** Beside the numbers: when they come back, and what to know when they do not stop this person. */
  const About = ({ u }: { u: UsesToday }) => !byLeft(u.features).limited.length ? null : (
    <>
      <p>{`All of it comes back at ${new Date(u.resets).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}, your time`}</p>
      {!u.inForce && <p>These are the planned limits. Uses are only counted for now, and nobody is stopped</p>}
      {u.admin && <p>Administrators have no limits. This is what other people with a login see</p>}
    </>
  );

  return (
    <section class="set" id="uses" ref={(el: HTMLElement) => { here = el; }}>
      <div class="setname"><h2>Left today</h2>{() => uses.value && <About u={uses.value} />}</div>
      <div>{() => (uses.value ? <Rows u={uses.value} /> : failed.value ? <p class="ferr" role="alert">Could not read this. Open the page again</p> : <p class="meta">Loading</p>)}</div>
    </section>
  );
}
