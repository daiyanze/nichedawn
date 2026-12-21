/** The share and the day bands of the payoff tables (/record, /replay). */
import type { Payoff } from "../../src/record";

export const pct = (k: number, n: number) => (n ? `${(Math.round((1000 * k) / n) / 10).toLocaleString("en-US")}%` : "");

export const band = (b: Payoff["bands"][number]) => (b.to === null ? `${b.from}+ days` : b.from === b.to ? `day ${b.from}` : `day ${b.from} to ${b.to}`);
