/** A small bar chart as an SVG string: one bar a day, the last one in the brand's orange, the highest and the last with their number. No DOM. */
export interface Bar { at: string; n: number }

export function bars(days: Bar[], w = 340, h = 96): string {
  const top = 16, foot = 16, max = Math.max(1, ...days.map((d) => d.n)), step = w / days.length, bw = Math.min(32, step - 4), hi = days.findIndex((d) => d.n === max);
  const at = (i: number) => (step * i + (step - bw) / 2).toFixed(1), high = (n: number) => (n ? Math.max(2, (n / max) * (h - top - foot)) : 0);
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${days.map((d) => `${d.at}: ${d.n}`).join(", ")}">${days.map((d, i) => {
    const y = h - foot - high(d.n), last = i === days.length - 1, mid = (step * i + step / 2).toFixed(1);
    return `<rect class="${last ? "adb on" : "adb"}" x="${at(i)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${high(d.n).toFixed(1)}" rx="2" data-l="${d.at}" data-v="${d.n}"/>${last || i === hi ? `<text x="${mid}" y="${(y - 4).toFixed(1)}" text-anchor="middle">${d.n.toLocaleString("en-US")}</text>` : ""}`;
  }).join("")}<text x="0" y="${h - 3}">${days[0]?.at ?? ""}</text><text x="${w}" y="${h - 3}" text-anchor="end">${days.at(-1)?.at ?? ""}</text></svg>`;
}

/** New above the line and gone below it, one pair a day. */
export function updown(days: { at: string; up: number; down: number }[], w = 560, h = 190): string {
  const step = w / Math.max(1, days.length), bw = Math.min(32, step - 8), most = Math.max(1, ...days.map((d) => d.up + d.down)), room = h - 56, n = (v: number) => v.toLocaleString("en-US");
  const zero = 16 + (Math.max(0, ...days.map((d) => d.up)) / most) * room, high = (v: number) => (v ? Math.max(2, (v / most) * room) : 0);
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${days.map((d) => `${d.at}: +${d.up} -${d.down}`).join(", ")}">${days.map((d, i) => {
    const x = (step * i + (step - bw) / 2).toFixed(1), mid = (step * i + step / 2).toFixed(1), up = high(d.up), down = high(d.down), t = (y: number, s: string) => `<text x="${mid}" y="${y.toFixed(1)}" text-anchor="middle">${s}</text>`;
    return `<rect class="${i === days.length - 1 ? "adb on" : "adb"}" x="${x}" y="${(zero - up).toFixed(1)}" width="${bw.toFixed(1)}" height="${up.toFixed(1)}" rx="2"/><rect class="adb gone" x="${x}" y="${(zero + 2).toFixed(1)}" width="${bw.toFixed(1)}" height="${down.toFixed(1)}" rx="2"/>${t(zero - up - 5, n(d.up))}${t(zero + down + 16, n(d.down))}${t(h - 3, d.at)}`;
  }).join("")}</svg>`;
}

/** A line over time from zero, in the text colour; `main` adds a rule at half the height and stretches less. */
export function trend(points: number[], w: number, h: number, main = false): string {
  const max = Math.max(1, ...points), foot = h - 1, step = w / Math.max(1, points.length - 1);
  const line = points.map((n, i) => `${i ? "L" : "M"}${(i * step).toFixed(1)},${(foot - (n / max) * (h - 6)).toFixed(1)}`).join("");
  return `<svg class="trend" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${main ? `<line class="half" x1="0" x2="${w}" y1="${h / 2}" y2="${h / 2}"/>` : ""}<line x1="0" x2="${w}" y1="${foot}" y2="${foot}"/><path d="${line}"/></svg>`;
}
