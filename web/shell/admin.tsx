/** The rail's list on the admin pages, in place of the site's own (app.css shows one or the other by data-admin on the root). */
import { Html, render } from "../../lean";
import { ic, type IconName } from "../components/icons";
import { BASE } from "../lib/site";

const PAGES: [path: string, name: string, icon: IconName][] = [["/admin/pipeline", "Data pipeline", "refresh"], ["/admin/monitor", "Monitoring", "activity"], ["/admin/users", "People", "publishers"]];

export function startAdmin(at: HTMLElement) {
  const link = (href: string, name: string, icon: IconName) => <li><a href={BASE + href} data-name={name} title={name}><Html html={ic(icon)} />{name}</a></li>;
  render(at, () => <><h2>Admin</h2><ul>{PAGES.map((p) => link(...p))}</ul><ul class="aback">{link("/", "Back to the app", "left")}</ul></>);
}
