/** The foot of the rail: who is logged in, a link to the account page and what is left today; or the way to log in. Whoever has no Pro sees how long the free trial still goes, and after it is led to the prices while Pro is sold. Empty while accounts are off. An administrator also gets a link to the admin pages in the footer, and everybody one to the prices while Pro is sold and one to the page for sponsors while it is open to them. */
import { effect, Html, render } from "../../lean";
import { ic } from "../components/icons";
import { RailLeft } from "../components/uses";
import { me, whenEnded, whenStopped } from "../lib/me";
import { BASE, data, redraw } from "../lib/site";

export function startAccount(at: HTMLElement, footer: HTMLElement) {
  whenEnded(() => { data.clear(); redraw(); });
  // the rail comes from the Worker without what is stopped
  whenStopped(() => location.reload());
  // added only for an administrator: nobody else is to learn from the page that there is an admin
  const admin = (<a href={`${BASE}/admin`}>Admin</a>) as HTMLElement;
  const prices = (<a href="/pricing">Pricing</a>) as HTMLElement;
  const sponsor = (<a href={`${BASE}/sponsor`}>Sponsor us</a>) as HTMLElement;
  effect(() => { if (me.value.selling) footer.insertBefore(prices, footer.children[1]); else prices.remove(); });
  effect(() => { if (me.value.sponsoring) footer.querySelector('[href^="/blog"]')!.after(sponsor); else sponsor.remove(); });
  effect(() => { if (me.value.user?.admin) footer.append(admin); else admin.remove(); });
  render(at, () => <>{() => {
    const { login, user } = me.value;
    if (user) {
      const name = user.name || user.email.split("@")[0];
      const left = user.pro || !user.trial ? 0 : Math.ceil((user.trial - Date.now()) / 86400_000);
      return (<>{left > 0 ? <a class="acctpro" href={`${BASE}/account#uses`}><Html html={ic("star")} />{left === 1 ? "Pro trial, last day" : `Pro trial, ${left} days left`}</a> : (me.value.selling || user.past) && !user.pro && <a class="acctpro" href="/pricing"><Html html={ic("star")} />{user.past?.at ? "Trial over, get Pro" : "Get Pro"}</a>}<div class="acctrow">
        <a class="acctme" href={`${BASE}/account`}>
          <span class="acctface" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
          <span class="acctwho" translate="no"><b>{name}</b><span>{user.email}</span></span>
        </a>
        <RailLeft />
      </div></>);
    }
    return login === "off" ? null : <a class="btn acctin" href={`${BASE}/login`}>Log in</a>;
  }}</>);
}
