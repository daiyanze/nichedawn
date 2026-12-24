/** The foot of the rail: whoever sponsors it. Empty while nobody does, for whoever pays, and while sponsors are closed. How to become one is in the footer (account.tsx). */
import type { SponsorsNow } from "../../src/me";
import { effect, render, signal, untrack } from "../../lean";
import { countSeen, nobody, SponsorCard } from "../components/sponsor";
import { place } from "../lib/left";
import { me, ready } from "../lib/me";
import { load } from "../lib/site";
import { lang } from "./i18n";

const AT = "/api/sponsor";
/** For the rail and for the tables: read once. Never fails. */
export const sponsors = () => load<SponsorsNow>(AT, { signal: null }).catch(() => nobody);

export function startSponsor(at: HTMLElement) {
  const now = signal<SponsorsNow>(nobody);
  render(at, () => <>{() => {
    const { rail } = now.value.shown;
    return rail ? <SponsorCard w={rail} l={lang} /> : null;
  }}</>);
  void ready.then(() => { if (me.peek().login !== "off") void sponsors().then((s) => { now.value = s; }); });
  // the rail stays while pages change: it is seen again on each of them
  let stop = () => {};
  effect(() => { place.value; const { rail } = now.value.shown; untrack(() => { stop(); if (rail && at.firstElementChild) stop = countSeen(at.firstElementChild, rail.id, "rail"); }); });
}
