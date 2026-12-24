/**
 * The two pieces of text the panel writes itself: the one-sentence conclusion under a reading and the
 * build brief the copy button puts on the clipboard. Fixed templates over the status and the numbers;
 * no language model.
 */
import type { Gap } from "../../src/types";
import { SITE } from "./config";
import { days, num, pct, siteText, statusLabel, users, verdictLabel, WORDS, type Lang } from "./i18n";
import type { Reading } from "./model";

function gapLine(g: Gap | null, L: Lang): string {
  if (!g) return "";
  if (L === "zh") {
    if (g.kind === "delisted") return `领头插件 ${g.name} 已经下架，留出了空位。`;
    if (g.kind === "stale") return `领头插件 ${g.name} 已经 ${num(g.days ?? 0, L)} 天没更新。`;
    return `领头插件 ${g.name} 评分只有 ${g.rating?.toFixed(1)}。`;
  }
  if (g.kind === "delisted") return `Its leader ${g.name} left the store: an opening.`;
  if (g.kind === "stale") return `Its leader ${g.name} has had no update for ${days(g.days ?? 0, L)}.`;
  return `Its leader ${g.name} is rated ${g.rating?.toFixed(1)}.`;
}

/** One or two sentences: what the status means for this term, with its numbers. */
export function conclusion(r: Reading, L: Lang): string {
  const lu = r.leader?.users ?? 0, left = r.daysLeft ?? 0, pace = Math.round(r.pace);
  const zhs = L === "zh";
  let s: string;
  switch (r.status) {
    case "New":
      s = zhs
        ? `新词：第一个插件 ${days(r.age ?? 0, L)}前上架，已有 ${num(r.entrants, L)} 个进场，领头者 ${users(lu, L)}。约 ${days(left, L)}后就超出“现在做”的期限。`
        : `A new term: the first extension launched ${days(r.age ?? 0, L)} ago, ${num(r.entrants, L)} entered so far and the leader has ${users(lu, L)}. About ${days(left, L)} left before the term is too old for Build now.`;
      break;
    case "Heating":
      s = left > 0
        ? zhs ? `正在升温：领头的新插件每天约增 ${num(pace, L)} 用户。窗口期约剩 ${days(left, L)}。`
          : `Heating up: the leading new extension gains about ${num(pace, L)} users a day. About ${days(left, L)} left before the term is too old for Build now.`
        : zhs ? `正在升温：领头的新插件每天约增 ${num(pace, L)} 用户，但按规则窗口期已过，后来者要有明显差异。`
          : `Heating up: the leading new extension gains about ${num(pace, L)} users a day, but by the rules the window has closed. A late entry needs a clear difference.`;
      break;
    case "Crowded":
      s = zhs ? `最近 120 天已有 ${num(r.entrants, L)} 个插件用这个词上架，新做要有明显差异。`
        : `${num(r.entrants, L)} extensions launched with this term in the last 120 days. A new one needs a clear difference.`;
      break;
    case "Taken":
      s = zhs ? `已有 ${users(lu, L)}的插件占住了这个词，正面竞争很难。`
        : `An extension with ${users(lu, L)} already owns this term. Competing head on is hard.`;
      break;
    case "Suspected spam":
      s = zhs ? "进场插件像同一批刷量产品，数字不能当信号，先跳过。"
        : "The entrants look like one batch pushed by the same hands. Their numbers are no signal, so skip it for now.";
      break;
    default:
      s = r.entrants <= 0
        ? zhs ? "最近 120 天没有插件用这个词上架，还没人动。" : "No extension launched with this term in the last 120 days. Nobody is moving on it yet."
        : zhs ? `沉寂：${num(r.entrants, L)} 个进场，领头者 ${users(lu, L)}，每天增长不到 10 个。先观察再做。`
          : `Quiet: ${num(r.entrants, L)} entered, the leader has ${users(lu, L)} and gains under 10 a day. Watch before building.`;
  }
  const g = gapLine(r.gap, L);
  return g ? `${s}${zhs ? "" : " "}${g}` : s;
}

export const termUrl = (term: string) => `${SITE}/app/term?t=${encodeURIComponent(term)}`;
export const itemUrl = (id: string) => `${SITE}/app/item?id=${encodeURIComponent(id)}`;

/** The build brief: term, reading, numbers, rivals and openings as Markdown, ending with the instruction. */
export function buildBrief(r: Reading, L: Lang): string {
  const W = WORDS[L], zhs = L === "zh";
  const src = r.source === "scan" ? (zhs ? `每日扫描 ${r.day}` : `daily scan of ${r.day}`) : (zhs ? `现场判定（商店名单 ${r.day}）` : `instant check (store list of ${r.day})`);
  const window = r.daysLeft === null ? (zhs ? "无（还没有新进场者）" : "none (no new entrant yet)")
    : r.daysLeft > 0 ? (zhs ? `约剩 ${days(r.daysLeft, L)}` : `about ${days(r.daysLeft, L)} left`) : (zhs ? "按规则已过" : "closed by the rules");
  const lines = [
    zhs ? `# 构建简报：${r.term}` : `# Build brief: ${r.term}`,
    "",
    zhs ? `Nichedawn 判定，来源：${src}` : `Nichedawn reading, from the ${src}`,
    "",
    zhs ? `- 状态：${statusLabel(r.status, L)}，早期分 ${r.early}/100，判定：${verdictLabel(r.verdict, L)}` : `- Status: ${r.status}, early score ${r.early}/100, call: ${verdictLabel(r.verdict, L)}`,
    zhs ? `- 窗口期：${window}` : `- Window: ${window}`,
    r.age === null ? (zhs ? "- 词龄：还没有进场者" : "- Term age: no entrant yet")
      : zhs ? `- 词龄：${days(r.age, L)}（第一个插件 ${r.firstSeen} 上架）` : `- Term age: ${days(r.age, L)} (first entrant launched ${r.firstSeen})`,
    zhs ? `- 进场者：${num(r.entrants, L)} 个（120 天内上架），名字带这个词的插件共 ${num(r.matched, L)} 个` : `- Entrants: ${num(r.entrants, L)} launched in the last 120 days, ${num(r.matched, L)} ${r.matched === 1 ? "extension" : "extensions"} with the term in their name`,
  ];
  if (r.leader) {
    const g = r.growth ? (zhs ? `，${days(r.growth.days, L)}内 ${pct(r.growth.pct)}` : `, ${pct(r.growth.pct)} over ${days(r.growth.days, L)}`) : "";
    lines.push(zhs ? `- 领头者：${r.leader.name}，${users(r.leader.users, L)}${g}` : `- Leader: ${r.leader.name}, ${users(r.leader.users, L)}${g}`);
  }
  lines.push(zhs ? `- 结论：${conclusion(r, L)}` : `- In short: ${conclusion(r, L)}`);
  if (r.rivals.length) {
    lines.push("", zhs ? "## 已进场的插件" : "## Extensions already in", "");
    for (const x of r.rivals)
      lines.push(`- ${x.name}: ${users(x.users, L)}${x.launched ? (zhs ? `，${x.launched} 上架` : `, launched ${x.launched}`) : ""} (${itemUrl(x.id)})`);
  }
  const open = [...r.weak.map((w) => siteText(w, L)), gapLine(r.gap, L)].filter(Boolean);
  if (r.hints.length) open.push(zhs ? `对手名字里常和这个词一起出现的词：${r.hints.join("、")}` : `Words rivals put next to the term: ${r.hints.join(", ")}`);
  for (const f of r.flags) open.push((zhs ? "注意：" : "Careful: ") + siteText(f, L));
  if (open.length) {
    lines.push("", zhs ? "## 空位信号" : "## Openings", "");
    for (const o of open) lines.push(`- ${o}`);
  }
  lines.push("", zhs ? `完整走势：${termUrl(r.term)}` : `Full trend: ${termUrl(r.term)}`, "", W.instruction, "");
  return lines.join("\n");
}
