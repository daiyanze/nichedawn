/** The foot of the rail: who is logged in, a link to the account page (and to the admin pages, for an administrator); or the way to log in. Empty while accounts are off. */
import { Html, render } from "../../lean";
import { ic } from "../components/icons";
import { RailLeft } from "../components/uses";
import { me, whenEnded } from "../lib/me";
import { BASE, data, redraw } from "../lib/site";

export function startAccount(at: HTMLElement) {
  whenEnded(() => { data.clear(); redraw(); });
  render(at, () => <>{() => {
    const { login, user } = me.value;
    if (user) {
      const name = user.name || user.email.split("@")[0];
      return (<>
        {user.admin && <a class="accttool" href={`${BASE}/admin`}><Html html={ic("admin")} />Admin</a>}
        <RailLeft />
        <a class="acctme" href={`${BASE}/account`}>
          <span class="acctface" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
          <span class="acctwho" translate="no"><b>{name}</b><span>{user.email}</span></span>
        </a>
      </>);
    }
    return login === "off" ? null : <a class="btn acctin" href={`${BASE}/login`}>Log in</a>;
  }}</>);
}
