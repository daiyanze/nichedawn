/** What stays when a term or extension page opened by its address cannot read its data: the Worker's summary, and a way to try again. */
import type { Child } from "../../lean";

/** Puts `note` under a summary that is on screen (summaryOf), in place of an earlier one. */
export function underSummary(el: HTMLElement, note: Child) {
  el.querySelector(".rest")?.remove();
  el.append(<div class="rest">{note}</div>);
}

/** The usual note; `href` is the page's own address, from the app's root. */
export const NotLoaded = ({ href }: { href: string }) => <p class="meta"><span>The rest of this page could not be read just now.</span> <a href={href}>Try again</a></p>;
