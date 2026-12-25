/** The box that takes a website: an address, a host or a name. It offers the sites the last count knows, and Enter with none chosen looks up what is typed. */
import { computed, effect, Html, onCleanup, signal } from "../../lean";
import type { Suggested } from "../../src/sites";
import { fmt, load, q } from "../lib/site";
import { ic } from "./icons";
import { plural } from "./ui";

const WAIT = 200;

export function SiteBox({ value, onPick }: { value: string; onPick: (site: string) => void }) {
  const typed = signal(value), open = signal(false), at = signal(-1), list = signal<Suggested[]>([]);
  const shown = computed(() => open.value && list.value.length > 0);
  onCleanup(effect(() => {
    const t = typed.value.trim();
    if (!open.value) return;
    if (t.length < 2) { list.value = []; return; }
    let on = true;
    const wait = setTimeout(() => load<Suggested[]>(`/api/sites/like?q=${q(t)}`).catch(() => []).then((l) => { if (on) { at.value = -1; list.value = l; } }), WAIT);
    onCleanup(() => { on = false; clearTimeout(wait); });
  }));
  const close = () => { open.value = false; at.value = -1; };
  const take = (s: string) => { close(); if (s.trim()) onPick(s.trim()); };
  const box = (
    <input type="search" id="siteq" name="s" role="combobox" aria-autocomplete="list" aria-controls="sitesug" autocomplete="off" spellcheck="false" maxlength="200" enterkeyhint="search"
      placeholder="linkedin.com" aria-label="A website" aria-expanded={() => String(shown.value)} value={value}
      onBlur={close} onInput={() => { typed.value = box.value; at.value = -1; open.value = true; }}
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
        else if (e.key === "Enter") { e.preventDefault(); take(list.peek()[at.peek()]?.site ?? box.value); }
      }} />
  ) as HTMLInputElement;
  onCleanup(effect(() => { if (at.value < 0) box.removeAttribute("aria-activedescendant"); else box.setAttribute("aria-activedescendant", `sitesug-${at.value}`); }));
  return (
    <form class="tsugform sitebox" role="search" onSubmit={(e: Event) => { e.preventDefault(); take(box.value); }}>
      <span class="siteglobe" aria-hidden="true"><Html html={ic("globe")} /></span>{box}<button type="submit" class="primary">Look up</button>
      {/* the press must not take the focus from the box, which would close the list before the click */}
      <div class="ddmenu tsug" hidden={() => !shown.value} onPointerDown={(e: Event) => e.preventDefault()} onMouseDown={(e: Event) => e.preventDefault()}>
        <div id="sitesug" role="listbox" aria-label="Websites">
          {() => list.value.map((x, i) => (
            <div class="tsugrow" role="option" id={`sitesug-${i}`} aria-selected={() => String(at.value === i)} onClick={() => take(x.site)}>
              <span translate="no">{x.site}</span><span class="meta nw">{`${fmt(x.n)} ${plural(x.n, "extension")}`}</span>
            </div>
          ))}
        </div>
      </div>
    </form>
  );
}
