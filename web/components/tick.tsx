/** Ticking extensions to compare: the box in front of a name in the lists, and the bar with the ones ticked (lib/tray.ts). */
import { COMPARE_MAX } from "../../src/compare";
import { Html, toast } from "../../lean";
import { stopped } from "../lib/stopped";
import { go } from "../lib/site";
import { compared, compareHref, isTicked, setTray, tick, tray, type Ticked } from "../lib/tray";
import { ic } from "./icons";
import { Icon } from "./ui";

export const Tick = ({ x }: { x: Ticked }) => (stopped("compare") ? null : (
  <label class="tick" title="Compare">
    <input type="checkbox" aria-label={`Compare ${x.name}`} checked={() => isTicked(x.id)} onChange={(e: Event) => {
      const box = e.target as HTMLInputElement;
      if (!tick(x, box.checked)) { box.checked = false; toast(`${COMPARE_MAX} at most. Take one out first`); }
    }} />
  </label>
));

const Bar = () => (
  <div class="cmpbar" role="region" aria-label="Extensions to compare">
    <ul>{() => tray.value.map((x) => (
      <li><Icon id={x.id} /><span class="cmpname" translate="no">{x.name}</span><button type="button" aria-label={`Take out ${x.name}`} onClick={() => tick(x, false)}><Html html={ic("close")} /></button></li>
    ))}</ul>
    <span class="cmpgo">
      <button type="button" class="linkbtn" onClick={() => setTray([])}>Clear</button>
      <button type="button" class="primary" disabled={() => tray.value.length < 2} onClick={() => go(compareHref(tray.peek().map((x) => x.id)))}>{() => (tray.value.length < 2 ? "Pick one more" : `Compare ${tray.value.length}`)}</button>
    </span>
  </div>
);

/** Under every page while something is ticked, except where these very ones are already side by side. */
export function startTray(panel: HTMLElement) {
  const same = () => tray.value.length === compared.value.length && tray.value.every((x) => compared.value.includes(x.id));
  panel.append(<div class="cmpdock" hidden={() => stopped("compare") || !tray.value.length || same()}><Bar /></div> as HTMLElement);
}
