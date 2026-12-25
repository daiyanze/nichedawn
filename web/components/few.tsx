/**
 * An extension with many users and few ratings (src/few.ts), drawn: its ratings on the length of the median of its size, and the ordinary reasons as
 * marks. One neutral colour, no sign of alarm: the figures say how many, never that something is wrong. The whole sentence is behind the "?".
 */
import { Html, type Child } from "../../lean";
import { FEW_WHY, fewSays, type Few } from "../../src/few";
import { ic, type IconName } from "./icons";
import { Help } from "./ui";

const n = (v: number) => v.toLocaleString("en-US");
/** The full length is the median. */
const Bar = ({ v, of }: { v: number; of: number }) => <span class="fewbar" aria-hidden="true">{v ? <i style={`width:${Math.min(100, (v / of) * 100)}%`} /> : null}</span>;

const USUAL: [IconName, string][] = [["office", "Company installs"], ["school", "School installs"], ["package", "Bundled software"]];
/** Where few ratings are usual: goes wherever the figures go. `children`: what the "?" says before the reason. */
export const FewUsual = ({ children }: { children?: Child }) => (
  <div class="fewwhy meta"><span>Few is usual for</span>{USUAL.map(([icon, name], i) => (
    // the "?" stays with the last mark, never on a line of its own
    <span class="fewtag"><Html html={ic(icon)} />{name}{i === USUAL.length - 1 ? <Help label="What is compared">{children}<p>{FEW_WHY}</p></Help> : null}</span>
  ))}</div>
);

/** On the extension's own page. */
export const FewFigure = ({ f, read }: { f?: Few | null; read: string }) => (f ? (
  <div class="card fewfig">
    <dl>
      <div><dt>Its ratings</dt><dd><Bar v={f.ratings} of={f.median} /><b>{n(f.ratings)}</b></dd></div>
      <div><dt>Median at similar users</dt><dd><Bar v={f.median} of={f.median} /><b>{n(f.median)}</b></dd></div>
    </dl>
    <FewUsual><p>{fewSays(f)}</p></FewUsual>
    <p class="fewread meta"><Html html={ic("log")} />{`Read on ${read}`}</p>
  </div>
) : null);

/** Under the rating in a table. */
export const FewMark = ({ f }: { f?: Few }) => (f ? <span class="fewmark meta" title={fewSays(f)}><Bar v={f.ratings} of={f.median} /><span>{`median ${n(f.median)}`}</span></span> : null);
