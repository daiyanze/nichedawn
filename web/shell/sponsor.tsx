/** The foot of the rail: whoever sponsors it, or a quiet line that says it can be had. Empty for whoever pays, and while sponsors are closed. */
import type { SponsorsNow } from "../../src/me";
import { effect, render, signal, untrack } from "../../lean";
import { countSeen, nobody, SponsorCard } from "../components/sponsor";
import { place } from "../lib/left";
import { me, ready } from "../lib/me";
import { BASE, load } from "../lib/site";
import { lang } from "./i18n";

const AT = "/api/sponsor";
/** For the rail and for the tables: read once. Never fails. */
export const sponsors = () => load<SponsorsNow>(AT, { signal: null }).catch(() => nobody);

export function startSponsor(at: HTMLElement) {
  const now = signal<SponsorsNow>(nobody);
  render(at, () => <>{() => {
    const { shown, offer } = now.value;
    return shown.rail ? <SponsorCard w={shown.rail} l={lang} /> : offer ? <a class="spoask" href={`${BASE}/sponsor`}>Sponsor this spot</a> : null;
  }}</>);
  void ready.then(() => { if (me.peek().login !== "off") void sponsors().then((s) => { now.value = s; }); });
  // the rail stays while pages change: it is seen again on each of them
  let stop = () => {};
  effect(() => { place.value; const { rail } = now.value.shown; untrack(() => { stop(); if (rail && at.firstElementChild) stop = countSeen(at.firstElementChild, rail.id, "rail"); }); });
}
