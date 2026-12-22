/**
 * The box on /following that takes a term to follow. It offers the terms the scan has readings of: those that match what is typed, or a few
 * worth following while it is empty. The arrows and Enter, or a press, take one; Enter with none chosen takes what is typed.
 */
import { computed, effect, onCleanup, signal } from "../../lean";
import type { TermIndex } from "../../src/types";
import { following } from "../lib/follow";
import { fmt } from "../lib/site";
import { matching, worthFollowing, type Suggestion } from "../lib/suggest";
import { VerdictChip } from "./ui";

const SHOWN = 8;

/** What a suggestion says beside its term. */
export const About = ({ x, gain }: { x: Suggestion; gain: boolean }) => (
  <span class="tsugfact">
    {x.call === "S" ? null : <VerdictChip v={x.call === "G" ? "GO" : "WATCH"} />}
    <span class="meta">{gain && x.gain > 0 ? `+${fmt(x.gain)} users` : x.users ? `biggest has ${fmt(x.users)} users` : "no new extension"}</span>
  </span>
);

export function TermBox({ idx, onPick }: { idx: TermIndex; onPick: (typed: string) => void }) {
  const typed = signal(""), open = signal(false), at = signal(-1);
  const list = computed(() => (typed.value.trim() ? matching(idx, typed.value, following.value.t, SHOWN) : worthFollowing(idx, following.value.t, SHOWN)));
  const close = () => { open.value = false; at.value = -1; };
  const take = (t: string) => { close(); onPick(t); };
  const box = (
    <input type="search" role="combobox" aria-autocomplete="list" aria-controls="tsug" autocomplete="off" spellcheck="false" maxlength="60"
      placeholder="Follow a term, e.g. chatgpt dots" aria-label="A term to follow" aria-expanded={() => open.value}
      onClick={() => { open.value = true; }} onBlur={close}
      onInput={() => { typed.value = box.value; at.value = -1; open.value = true; }}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.isComposing) return;
        const n = list.peek().length;
        if ((e.key === "ArrowDown" || e.key === "ArrowUp") && n) {
          e.preventDefault();
          // past either end is the box itself, with what was typed
          const step = e.key === "ArrowDown" ? 1 : -1;
          at.value = open.peek() ? ((at.peek() + 1 + step + n + 1) % (n + 1)) - 1 : step > 0 ? 0 : n - 1;
          open.value = true;
        } else if (e.key === "Escape" && open.peek()) { e.preventDefault(); e.stopPropagation(); close(); }
        else if (e.key === "Enter") { e.preventDefault(); take(list.peek()[at.peek()]?.term ?? box.value); }
      }} />
  ) as HTMLInputElement;
  onCleanup(effect(() => { if (at.value < 0) box.removeAttribute("aria-activedescendant"); else box.setAttribute("aria-activedescendant", `tsug-${at.value}`); }));
  return (
    <form class="right tsugform" onSubmit={(e: Event) => { e.preventDefault(); take(box.value); }}>
      {box}<button type="submit" class="btn">Follow</button>
      {/* the press must not take the focus from the box, which would close the list before the click */}
      <div class="ddmenu tsug" hidden={() => !open.value || (!list.value.length && !typed.value.trim())} onPointerDown={(e: Event) => e.preventDefault()} onMouseDown={(e: Event) => e.preventDefault()}>
        <p class="meta">{() => (!typed.value.trim() ? "Worth a look this week" : list.value.length ? "Terms with readings" : "No readings of this yet. Press Follow to follow it anyway")}</p>
        <div id="tsug" role="listbox" aria-label="Terms to follow">
          {() => list.value.map((x, i) => (
            <div class="tsugrow" role="option" id={`tsug-${i}`} aria-selected={() => at.value === i} onClick={() => take(x.term)}>
              <span translate="no">{x.term}</span><About x={x} gain={!typed.value.trim()} />
            </div>
          ))}
        </div>
      </div>
    </form>
  );
}
