/**
 * A sponsor as the site shows it: a row over a table, a card at the foot of the rail, a note under a blog post. The page
 * where somebody applies and the admin's page draw the same pieces, so that a preview is the thing itself. The words are the sponsor's:
 * plain text, never translated by the page. Seen and opened are counted, and nothing about who did it.
 */
import type { SponsorPlace, SponsorsNow, SponsorWords, Tongue } from "../../src/me";
import { onCleanup } from "../../lean";

type W = Omit<SponsorWords, "url"> & { url?: string };
/** The line in the reader's language, or the other one while there is none. */
export const lineFor = (w: Pick<SponsorWords, "line" | "zh">, l: Tongue) => (l === "zh" ? w.zh || w.line : w.line || w.zh);
export const TAG: Record<Tongue, string> = { en: "Sponsor", zh: "赞助" };
const POSTS: Record<Tongue, string> = { en: "Sponsor of this blog. We write the posts ourselves", zh: "本博客的赞助方。文章由我们自己写" };

/** Paid for, so no search engine takes it for our recommendation. The page adds the rest of an outside link (lean/links.ts). */
const link = (w: W) => (w.url ? { href: w.url, target: "_blank", rel: "sponsored nofollow noopener" } : {});

export const Logo = ({ w, px }: { w: Pick<W, "name" | "logo">; px: number }) => (w.logo
  ? <img class="spologo" src={w.logo} alt="" width={px} height={px} style={`width:${px}px;height:${px}px`} />
  : <span class="spologo" aria-hidden="true" style={`width:${px}px;height:${px}px;font-size:${Math.round(px / 2)}px`}>{[...w.name][0] ?? ""}</span>);

export const SponsorLine = ({ w, l }: { w: W; l: Tongue }) => (
  <a class="spoline" translate="no" {...link(w)}><Logo w={w} px={20} /><b>{w.name}</b><span>{lineFor(w, l)}</span><small>{TAG[l]}</small></a>
);
export const SponsorCard = ({ w, l }: { w: W; l: Tongue }) => (
  <a class="spocard" translate="no" {...link(w)}><span><Logo w={w} px={20} /><b>{w.name}</b><small>{TAG[l]}</small></span><span>{lineFor(w, l)}</span></a>
);
export const SponsorEnd = ({ w, l }: { w: W; l: Tongue }) => (
  <aside class="spoend" translate="no" aria-label={TAG[l]}><a {...link(w)}><Logo w={w} px={40} /><span><b>{w.name}</b><span>{lineFor(w, l)}</span></span></a><small>{POSTS[l]}</small></aside>
);

const tell = (id: string, place: SponsorPlace, what: "view" | "click") => { navigator.sendBeacon?.("/api/sponsor/seen", JSON.stringify({ id, place, what })); };

/** Counts one view once half of `el` has been in sight for a second, and every click on it. Returns what stops it. */
export function countSeen(el: Element, id: string, place: SponsorPlace): () => void {
  let timer = 0;
  const seen = new IntersectionObserver(([e]) => {
    clearTimeout(timer);
    if (e.isIntersecting) timer = window.setTimeout(() => { if (document.hidden) return; seen.disconnect(); tell(id, place, "view"); }, 1000);
  }, { threshold: 0.5 });
  const click = (e: Event) => { if ((e as MouseEvent).button < 2 && (e.target as Element).closest("a")) tell(id, place, "click"); };
  seen.observe(el);
  // the middle button opens a link too, and says "auxclick"
  for (const t of ["click", "auxclick"]) el.addEventListener(t, click);
  const stop = () => { clearTimeout(timer); seen.disconnect(); for (const t of ["click", "auxclick"]) el.removeEventListener(t, click); };
  onCleanup(stop);
  return stop;
}

/** Who sponsors the site now. A site that does not answer has nobody. */
export const nobody: SponsorsNow = { shown: {}, offer: false };
