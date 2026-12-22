/** One bar a point over a stretch of time, from zero, as wide as its place: the charts of the monitoring and usage pages. A bar says its time and number under the pointer. */
import { bindTips } from "../lib/site";
import { spell } from "../lib/when";

/** main: the page's large chart, with a rule at half the height. unit: "ms" after the number. The numbers are said beside the chart, so a reader of the screen skips the bars. */
export const Cols = ({ points, from, step, now, main, on, unit = "" }: { points: number[]; from: number; step: number; now: number; main?: boolean; on?: boolean; unit?: string }) => {
  const max = Math.max(1, ...points);
  return (
    <div class={{ adcols: true, main: !!main, on: !!on }} aria-hidden="true" ref={bindTips}>
      {points.map((n, i) => <span tabindex={-1} data-v={`${Math.round(n).toLocaleString("en-US")}${unit && ` ${unit}`}`} data-l={spell(from + i * step, step, now)}>{n > 0 && <i style={`height:${((n / max) * 100).toFixed(1)}%`}></i>}</span>)}
    </div>
  );
};
