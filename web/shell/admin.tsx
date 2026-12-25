/** The rail's list on the admin pages, in place of the site's own (app.css shows one or the other by data-admin on the root). */
import type { AdminHome } from "../../src/me";
import { Html, render, signal } from "../../lean";
import { ic, type IconName } from "../components/icons";
import { BASE, load } from "../lib/site";

const PAGES: [path: string, name: string, icon: IconName, waits?: keyof AdminHome["waiting"]][] = [
  ["/admin", "Overview", "today"], ["/admin/pipeline", "Data pipeline", "refresh", "pipeline"], ["/admin/monitor", "Monitoring", "activity", "monitor"], ["/admin/visitors", "Visitors", "globe"], ["/admin/usage", "Usage", "eye"], ["/admin/users", "People", "publishers", "users"], ["/admin/mail", "Mail", "mail"], ["/admin/limits", "Access and limits", "sliders"], ["/admin/ports", "Port gaps", "ports"],
  ["/admin/requests", "Corrections and removal", "info", "requests"], ["/admin/wins", "Wins", "wins", "wins"], ["/admin/sponsors", "Sponsors", "flame", "sponsors"], ["/admin/pro", "Pro and credits", "star", "pro"],
];

/** How many things each page has to look at. A rail without its numbers is fine: a read that fails shows none. */
const waiting = signal<AdminHome["waiting"] | null>(null);
export const readWaiting = () => load<AdminHome>("/api/admin/home", { signal: null }).then((h) => { waiting.value = h.waiting; }, () => {});

export function startAdmin(at: HTMLElement) {
  const link = (href: string, name: string, icon: IconName, waits?: keyof AdminHome["waiting"]) => (
    <li><a href={BASE + href} data-name={name} title={name}><Html html={ic(icon)} />{name}{() => (waits && waiting.value?.[waits] ? <span class="n">{waiting.value[waits]}</span> : null)}</a></li>
  );
  render(at, () => <><h2>Admin</h2><ul>{PAGES.map((p) => link(...p))}</ul><ul class="aback">{link("/", "Back to the app", "left")}</ul></>);
}
