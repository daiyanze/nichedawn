/** What stays when a term or extension page opened by its address cannot read its data: the Worker's summary, and a way to try again. */
import type { Child } from "../../lean";
import { over } from "../lib/me";

/** Puts `note` under a summary that is on screen (summaryOf), in place of an earlier one. */
export function underSummary(el: HTMLElement, note: Child) {
  // the note that the day's uses are used up is not replaced by one that says less
  if (over.peek() && el.querySelector(".lgover")) return;
  el.querySelector(".rest")?.remove();
  // before the questions and answers of a term: what the reader can do next comes first
  el.insertBefore(<div class="rest">{note}</div>, el.querySelector(".faq"));
}

/** The usual note; `href` is the page's own address, from the app's root. */
export const NotLoaded = ({ href }: { href: string }) => <p class="meta"><span>The rest of this page could not be read just now.</span> <a href={href}>Try again</a></p>;
