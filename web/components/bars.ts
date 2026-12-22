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
