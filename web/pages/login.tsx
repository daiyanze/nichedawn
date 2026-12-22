/** /login: logging in on a page of its own, for links from the landing page and a login that Google or GitHub turned away. */
import { LoginPage } from "../components/login";
import { me } from "../lib/me";
import { BASE, go, show, title } from "../lib/site";

export default function loginPage() {
  // only a page of the app: an address from outside is not followed
  const asked = new URLSearchParams(location.search).get("next") ?? "", next = /^\/app(\/[\w./-]*)?(\?[^\\]*)?$/.test(asked) ? asked : BASE;
  if (me.peek().user || me.peek().login === "off") return go(me.peek().user ? next : BASE);
  title("Log in");
  show(<LoginPage next={next} />);
}
