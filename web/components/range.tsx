/** The choice between a day, a week and a month at the top of the monitoring, visitors and usage pages. */
import type { MonitorRange } from "../../src/me";
import type { Signal } from "../../lean";

/** step: what one point of a chart stands for. */
export const RANGE: [id: MonitorRange, label: string, step: string][] = [["24h", "24 hours", "an hour"], ["7d", "7 days", "6 hours"], ["30d", "30 days", "a day"]];
export const rangeFrom = (s: string | null): MonitorRange => RANGE.find((r) => r[0] === s)?.[0] ?? "24h";

export const RangePick = ({ range, pick }: { range: Signal<MonitorRange>; pick: (id: MonitorRange) => void }) => (
  <span class="adseg" role="group" aria-label="Range">{RANGE.map(([id, label]) => <button type="button" aria-pressed={() => String(range.value === id)} onClick={() => pick(id)}>{label}</button>)}</span>
);
