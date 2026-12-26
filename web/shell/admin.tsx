/** The rail's list on the admin pages, in place of the site's own (app.css shows one or the other by data-admin on the root). */
import type { AdminHome } from "../../src/me";
import { Html, render, signal } from "../../lean";
import { ic, type IconName } from "../components/icons";
import { BASE, load } from "../lib/site";

type Entry = [path: string, name: string, icon: IconName, waits?: keyof AdminHome["waiting"]];
/** The pages by what they are for. The first one stands alone, above the groups. */
const GROUPS: [head: string, pages: Entry[]][] = [
  ["", [["/admin", "Overview", "today"]]],
  ["Running the site", [["/admin/pipeline", "Data pipeline", "refresh", "pipeline"], ["/admin/monitor", "Monitoring", "activity", "monitor"], ["/admin/visitors", "Visitors", "globe"], ["/admin/usage", "Usage", "eye"]]],
  ["Features", [["/admin/features", "Feature switches", "toggle"], ["/admin/limits", "Access and limits", "sliders"], ["/admin/free", "Free accounts", "user"], ["/admin/ports", "Port gaps", "ports"], ["/admin/sites", "By website", "globe"], ["/admin/names", "Name checks", "search"], ["/admin/listing", "Listing checks", "checklist"], ["/admin/alike", "Lookalikes", "copy"], ["/admin/few", "Few ratings", "star"], ["/admin/reread", "Reading again", "log"]]],
  ["People and requests", [["/admin/users", "People", "publishers", "users"], ["/admin/mail", "Mail", "mail"], ["/admin/requests", "Corrections and removal", "info", "requests"], ["/admin/wins", "Wins", "wins", "wins"]]],
  ["Income", [["/admin/pro", "Pro and credits", "star", "pro"], ["/admin/sponsors", "Sponsors", "flame", "sponsors"]]],
];

/** How many things each page has to look at. A rail without its numbers is fine: a read that fails shows none. */
const waiting = signal<AdminHome["waiting"] | null>(null);
export const readWaiting = () => load<AdminHome>("/api/admin/home", { signal: null }).then((h) => { waiting.value = h.waiting; }, () => {});

export function startAdmin(at: HTMLElement) {
  const link = (href: string, name: string, icon: IconName, waits?: keyof AdminHome["waiting"]) => (
    <li><a href={BASE + href} data-name={name} title={name}><Html html={ic(icon)} />{name}{() => (waits && waiting.value?.[waits] ? <span class="n">{waiting.value[waits]}</span> : null)}</a></li>
  );
  render(at, () => <>{GROUPS.map(([head, pages]) => <><h2>{head || "Admin"}</h2><ul aria-label={head || "Admin"}>{pages.map((p) => link(...p))}</ul></>)}<ul class="aback">{link("/", "Back to the app", "left")}</ul></>);
}
