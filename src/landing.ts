/**
 * The landing page (/): web/landing/index.html with the latest scan's numbers and the hero's picture written into it by the build, so
 * the page is plain HTML a search engine reads without running anything. The part between <!--proof--> and
 * <!--/proof--> shows real numbers and extensions from the latest scan; a build with no data leaves those parts out.
 */
import { TODAY, type Today } from "./today";
import { prototypePrompt, type Brief } from "./brief";
import { PANEL_PAGE } from "./gate";
import { SAMPLE_SITE, samples, type Sample } from "./sample";
import { statusCls, termChart } from "../web/components/termchart";
import { ICONS, type IconName } from "../web/components/icons";
import { COATS, place, point, r1, sit, stand } from "./meerkat";
import { zh } from "../web/shell/zh";
import { shareHead } from "./share";
import { ORIGIN } from "./summary";
import { toZh } from "./tozh";

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const num = (n: number) => n.toLocaleString("en-US");
/** Extensions shown on the landing page. */
export const LANDING_ROWS = 6;
/** Platforms shown on the landing page. */
export const LANDING_PLATFORMS = 4;
const PROOF = /<!--proof-->[\s\S]*?<!--\/proof-->/g;

/** One extension that took off: its name, users, age and how many extensions its publisher has. */
const row = (x: Today["rising"][number]) =>
  `<tr><td><a class="nm" href="/app/item?id=${esc(x.id)}"><img class="ico" src="/icon/${esc(x.id)}?s=64" width="18" height="18" alt="" loading="lazy"><span translate="no">${esc(x.name)}</span></a></td>` +
  `<td class="n">${num(x.users)}</td><td class="n">${x.age === null ? "" : `${num(x.age)} ${x.age === 1 ? "day" : "days"} ago`}</td>` +
  `<td class="meta hide-s">${x.pubN > 1 ? `${num(x.pubN)} extensions` : "first extension"}</td></tr>`;

/** One scan as days.json has it. */
export interface ScanMeta { ids?: number; new?: number; gone?: number; checked?: number; go?: number; watch?: number; skip?: number; top?: string }
/** Extensions that float above the sun in the hero, in the accent. */

const { cream, brown, orange } = COATS;

/**
 * The footer's picture: the ground with a row of burrows, a meerkat on watch in most of them, each as far out as it
 * dares, and what one of them brought home beside the empty one. Each ducks or rises now and then at its own pace.
 * It is decoration, so it says nothing to a screen reader. Like the hero it is drawn from a fixed sequence.
 */
export function lookoutsSvg(): string {
  let seed = 97;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const W = 1120, H = 150, gy = 112;
  const small = stand(cream, { tilt: -7, x: 1.2 }), middle = stand(brown, { tilt: -4, x: 1.6 }), big = stand(orange, { tilt: 3, x: 1.4 });
  // where the burrow is, how wide, who is in it, how far below the ground its feet are, and how far it moves (down is more)
  const holes: [number, number, string | null, number, number, boolean][] = [
    [112, 1.5, small, 26, 16, false], [325, 1.7, middle, 40, -18, false], [560, 1.9, big, 12, 22, false],
    [795, 1.5, null, 0, 0, false], [1000, 1.4, middle, 24, 14, true],
  ];
  let grass = "", stones = "";
  for (let i = 0; i < 64; i++) {
    const x = r1(rnd() * W), h = r1(4 + rnd() * 8), lean = r1((rnd() - 0.5) * 5);
    if (holes.some(([hx, k]) => Math.abs(hx - x) < 24 * k)) continue;
    grass += `<path d="M${x} ${gy}l${lean} ${-h}"/>`;
  }
  for (let i = 0; i < 46; i++) {
    const z = r1(4 + rnd() * 4);
    stones += `<rect x="${r1(rnd() * W)}" y="${r1(gy + 9 + rnd() * 24)}" width="${z}" height="${z}" rx="${r1(z * 0.22)}" opacity="${r1(0.08 + rnd() * 0.12)}"/>`;
  }
  const clips = holes.map(([x, k], i) => `<clipPath id="lk${i}"><path d="M${x - 44} 0H${x + 44}V${gy}a${r1(22 * k)} ${r1(4.6 * k)} 0 0 1 -88 0z"/></clipPath>`).join("");
  const burrows = holes.map(([x, k, o, deep, move, flip], i) =>
    `<ellipse cx="${x}" cy="${gy}" rx="${r1(22 * k)}" ry="${r1(4.6 * k)}" fill="var(--surface-2)" stroke="currentColor" stroke-opacity=".5" stroke-width="1.2"/>` +
    (o ? `<g clip-path="url(#lk${i})"><g class="peek" style="--h:${move}px;--d:${r1(7 + rnd() * 5)}s;--o:${r1(-rnd() * 9)}s">${place(x, gy + r1(deep * k), k, flip, o)}</g></g>` : "")).join("");
  const loot = [[0, 0, -8], [15, 2, 10], [8, -12, 4]].map(([dx, dy, rot]) => `<rect x="${838 + dx! - 6}" y="${gy - 8 + dy! - 6}" width="12" height="12" rx="2.6" fill="#ff7a1a" transform="rotate(${rot} ${838 + dx!} ${gy - 8 + dy!})"/>`).join("");
  return `<svg class="footart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs>${clips}</defs>` +
    `<g stroke="currentColor" stroke-opacity=".4" stroke-width="1.2" stroke-linecap="round">${grass}</g><path d="M0 ${gy}H${W}" stroke="currentColor" stroke-width="1.5"/>` +
    `<g fill="currentColor">${stones}</g>${burrows}${loot}</svg>`;
}

/**
 * The hero's picture: the store as a world. A planet built of small tiles, an extension each, so large that only the
 * top of it fits in the window; day breaks along its edge, so the tiles are brightest there and fade into the dark
 * below. The extensions taking off today have left the ground and float above it in the accent (each named, and a
 * link to its page). Three meerkats stand on the edge, small against it,; a few far tiles are stars.
 * It is as wide as the window, and a narrow window sees the middle of it. A third of the tiles twinkle and the
 * floating ones bob, each at its own pace. The shades and paces come from a fixed sequence, so the same build draws
 * the same picture.
 */
/** Seconds for the light to cross the world once; landing.css has the same number. */
const WAVE = 10;
/** What the tiles of the picture stand for: kinds of thing an extension does, each by its icon. */
const USES: IconName[] = ["shield", "capture", "tabs", "key", "play", "translate", "pen", "clock", "volume", "search", "moon", "download", "tag", "mail", "code", "star"];
/** What each tile says when it is lit, under the picture and to a screen reader. */
const USE_NAME: Record<string, string> = { shield: "Block ads", capture: "Screenshots", tabs: "Tabs", key: "Passwords", play: "Video", translate: "Translate", pen: "Writing", clock: "Timers", volume: "Volume", search: "Search", moon: "Dark mode", download: "Downloads", tag: "Prices", mail: "Mail", code: "Developer tools", star: "Bookmarks" };
export function dawnSvg(): string {
  let seed = 97;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // drawn far wider than it is tall: the page shows it at the height the window has left, cut to its middle, so nothing of it is below the first screen
  const W = 2400, H = 500, cx = W / 2, cy = 1610, R = 1360;
  /** The ground under x: how high the edge is there, and how far it leans. */
  const edge = (x: number) => ({ y: cy - Math.sqrt(R * R - (x - cx) ** 2), lean: (Math.asin((x - cx) / R) * 180) / Math.PI });
  const glyph = (name: IconName, size: number, ink: string, o = 1) => `<g transform="translate(${r1(-size / 2)} ${r1(-size / 2)}) scale(${r1(size / 16 * 100) / 100})" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"${o < 1 ? ` opacity="${o}"` : ""}>${ICONS[name]}</g>`;
  // few large tiles, each marked with something extensions do, so the world says what it is made of
  const S = 84, GAP = 12;
  let tiles = "", slot = "", laid = 0, first = true;
  for (let ring = 0; ring < 3; ring++) {
    const r = R - S / 2 - ring * (S + GAP), step = (S + GAP) / r;
    for (let i = -12; i <= 12; i++) {
      const a = (i + (ring % 2) / 2) * step, x = cx + r * Math.sin(a), y = cy - r * Math.cos(a), deg = r1((a * 180) / Math.PI);
      const roll = rnd(), tone = rnd(), own = rnd(), pace = rnd(), start = rnd();
      if (x < -S || x > W + S) continue;
      const at = `transform="translate(${r1(x)} ${r1(y)}) rotate(${deg})"`, box = `x="${-S / 2}" y="${-S / 2}" width="${S}" height="${S}" rx="19"`;
      // the place the orange tile has left
      if (!ring && !i) { slot = `<g class="lpslot" ${at}><rect ${box} fill="none" stroke="currentColor" stroke-opacity=".5" stroke-width="1.5" stroke-dasharray="5 7"/><g class="lpslotic">${glyph("plus", S * 0.3, "currentColor", 0.6)}</g></g>`; continue; }
      // day comes over the edge from the middle of the picture: tiles are lighter in tone below and to the sides, and a few are dark
      const dark = roll < 0.17, depth = [1, 0.62, 0.38][ring]!, side = 0.55 + 0.45 * Math.exp(-((x - cx) ** 2) / (2 * 520 ** 2)), fade = Math.max(0, Math.min(1, (H - 20 - y) / 140));
      const op = r1((dark ? 0.95 : 0.1 + 0.16 * tone) * depth * side * fade * 100) / 100;
      if (op < 0.02) continue;
      // the light drifts: a band of it crosses the world from the left, and about one tile in four keeps a pace of its own
      const turn = r1(WAVE * ((x - cx) / 1440 - ring * 0.12 - roll * 0.05) - 2 * WAVE);
      const move = own < 0.25 ? ` class="tw" style="--d:${r1(3.2 + pace * 4.2)}s;--o:${r1(-start * 7)}s"` : ` style="animation-delay:${turn}s"`;
      const use = USES[(laid++ * 7 + ring * 3) % USES.length]!;
      const mark = dark && ring < 2 ? glyph(use, S * 0.46, "var(--surface-1)", r1(Math.min(1, depth * fade + 0.2) * 100) / 100) : glyph(use, S * 0.46, "currentColor", r1(Math.max(0.12, 0.7 * depth * side * fade) * 100) / 100);
      // the tiles that are plain to see can be lit: one stop for the keyboard, the arrow keys go from tile to tile
      const live = ring < 2 && fade > 0.5;
      tiles += live ? `<g class="lpuse" role="button" tabindex="${first ? 0 : -1}" aria-label="${USE_NAME[use]}" ${at}><g class="lift"><rect fill-opacity="${op}"${move} ${box}/>${mark}</g></g>` : `<g ${at}><rect fill-opacity="${op}"${move} ${box}/>${mark}</g>`;
      if (live) first = false;
    }
  }
  let stars = "";
  for (let i = 0; i < 120; i++) {
    const x = r1(rnd() * W), y = r1(rnd() * 270), z = r1(2 + rnd() * 3.4), o = r1((0.12 + rnd() * 0.4) * 100) / 100;
    if (y > edge(x).y - 26) continue;
    stars += `<rect x="${x}" y="${y}" width="${z}" height="${z}" rx="${r1(z * 0.22)}" opacity="${o}"/>`;
  }
  // the sky's own light, small: a sun of tiles with rays by day, a crescent of tiles by night. The page shows the one its theme calls for
  const disc = (ox: number, oy: number, rad: number, keep: (dx: number, dy: number) => boolean) => {
    let out = "";
    for (let dy = -rad; dy <= rad; dy += 5) for (let dx = -rad; dx <= rad; dx += 5) if (Math.hypot(dx, dy) <= rad && keep(dx, dy)) out += `<rect x="${ox + dx - 2}" y="${oy + dy - 2}" width="4" height="4" rx="1"/>`;
    return out;
  };
  const lx = cx + 178, ly = 62;
  const rays = Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5; return `<rect x="-2.4" y="-5" width="4.8" height="10" rx="1.3" transform="translate(${r1(lx + 41 * Math.sin(a))} ${r1(ly - 41 * Math.cos(a))}) rotate(${i * 36})"/>`; }).join("");
  const press = `<circle cx="${lx}" cy="${ly}" r="52" fill="transparent"/>`;
  const sun = `<g class="lpday lpsw" role="button" tabindex="0" aria-label="Switch to the dark theme" fill="#f0a81e">${press}${disc(lx, ly, 25, () => true)}${rays}</g>`;
  const moon = `<g class="lpnite lpsw" role="button" tabindex="0" aria-label="Switch to the light theme" fill="currentColor">${press}${disc(lx, ly, 25, (dx, dy) => Math.hypot(dx - 9, dy + 6) > 19.5)}</g>`;
  // by day a few clouds of tiles drift where the stars were
  const cloud = (ox: number, oy: number, rows: number[][]) => rows.map((row, j) => row.map((dx) => `<rect x="${ox + dx * 11}" y="${oy + j * 11}" width="9" height="9" rx="2"/>`).join("")).join("");
  const clouds = `<g class="lpday lpclouds" fill="currentColor">${cloud(cx - 560, 96, [[1, 2, 3], [0, 1, 2, 3, 4, 5]])}${cloud(cx - 330, 30, [[2, 3], [0, 1, 2, 3, 4]])}${cloud(cx + 480, 40, [[1, 2, 3, 4], [0, 1, 2, 3, 4, 5, 6]])}${cloud(cx - 980, 150, [[1, 2], [0, 1, 2, 3]])}${cloud(cx + 900, 130, [[1, 2, 3], [0, 1, 2, 3, 4]])}</g>`;
  // one tile has lifted off its place and floats large over it, in orange: the one that is taking off
  const LEAD = 132, ly0 = r1(edge(cx).y - 112);
  const lead = `<g transform="translate(${cx} ${ly0}) rotate(6)"><g class="lplead"><rect x="${-LEAD / 2}" y="${-LEAD / 2}" width="${LEAD}" height="${LEAD}" rx="29" fill="#ff7a1a"/><g class="lpleadic">${glyph("trends", LEAD * 0.46, "#1a0d00")}</g></g></g>`;
  // the lit tile's name stands by the large one (above it where the picture is cut to its middle); the page's script writes it
  const named = `<text class="lpname lw" aria-hidden="true" x="${cx + LEAD / 2 + 26}" y="${ly0 + 9}"></text><text class="lpname ln" aria-hidden="true" text-anchor="middle" x="${cx}" y="${ly0 - LEAD / 2 - 20}"></text>`;
  const rope = `<path d="M${cx} ${r1(ly0 + LEAD / 2 + 14)}V${r1(edge(cx).y - 8)}" stroke="currentColor" stroke-opacity=".35" stroke-width="1.5" stroke-dasharray="2 8" stroke-linecap="round"/>`;
  // the three stand on the edge beside it, each upright on its own patch of ground
  const on = (x: number, k: number, flip: boolean, figure: string) => { const g = edge(x); return `<g transform="translate(${x} ${r1(g.y + 1)}) rotate(${r1(g.lean)})">${place(0, 0, k, flip, figure)}</g>`; };
  const cats = on(cx - 126, 1.2, false, point(brown, { tilt: -4, x: 1.6 })) + on(cx - 196, 0.95, false, sit(cream, { tilt: -7, x: 1.2 })) + on(cx + 82, 1.5, true, stand(orange, { tilt: 3, x: 1.4 }));
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMin slice" role="img" aria-label="A world built of large tiles, each marked with something extensions do, so large that only its edge shows. One orange tile has lifted off it, under a small sun by day and a moon by night, and three meerkats stand watching">` +
    `<g class="lpstars lpnite" fill="currentColor">${stars}</g>${clouds}${sun}${moon}<g class="lpsun">${tiles}</g>${slot}${rope}${cats}${lead}${named}</svg>`;
}

const CALL: Record<string, [string, string]> = { GO: ["Build now", "go"], WATCH: ["Watch", "watch"], SKIP: ["Skip", "dorm"] };
const call = (v: string) => { const [word, dot] = CALL[v] ?? CALL.SKIP!; return `<span class="chipst" style="--dot:var(--${dot})"><i></i>${word}</span>`; };
const ago = (n: number | null) => (n === null ? "" : `${num(n)} ${n === 1 ? "day" : "days"} ago`);

const stat = (s: string) => `<span class="chipst ${statusCls(s)}"><i></i>${esc(s)}</span>`;
const left = (b: Brief) => (b.days_left === null ? "" : num(b.days_left));
/** Shown wherever made-up keywords stand in for the scan's. */
const SAMPLE_NOTE = `<p class="lpsample">Sample data, made up to show how it works</p>`;

/** One example keyword as the check page answers it: the call, why, the numbers behind it, who is there. */
function reading(x: Sample): string {
  const b = x.brief;
  const rivals = b.rivals.slice(0, 3).map((r) => `<li><span translate="no">${esc(r.name)}</span><span class="lpwhen">${ago(r.age)}</span><b>${num(r.users)}</b></li>`).join("");
  return `<p class="lpdemohead"><b translate="no">${esc(x.term)}</b>${call(x.v.verdict)}</p><p class="lpwhy">${esc(x.v.reasons)}</p>` +
    `<dl><div><dt>Status</dt><dd>${stat(x.v.status)}</dd></div><div><dt>First extension</dt><dd>${ago(b.wave_days)}</dd></div><div><dt>Extensions in</dt><dd>${num(b.entrants)}</dd></div>` +
    `<div><dt>Days left</dt><dd>${left(b)}</dd></div><div><dt>Early score</dt><dd>${x.v.early}<span class="lpof"> /100</span></dd></div></dl>` +
    `<p class="lpsub"><span>Biggest with this keyword</span><span>Users</span></p><ul class="lprivals">${rivals}</ul>`;
}

/** Check an idea, to try: a keyword to pick, and the answer the check page would give for it. */
function checkDemo(all: Sample[]): string {
  const picks = ["lumen chat export", "reel captions offline", "pdf to markdown", "recipe unit converter"].map((t) => all.find((x) => x.term === t)).filter((x): x is Sample => !!x);
  return `<div class="lptry" data-pick>${SAMPLE_NOTE}<div class="lppicks" role="group" aria-label="Sample keywords">` +
    picks.map((x, i) => `<button type="button" data-show="${i}" aria-pressed="${i === 0}" translate="no">${esc(x.term)}</button>`).join("") + `</div>` +
    picks.map((x, i) => `<div class="lpdemo lpreading" data-panel="${i}"${i ? " hidden" : ""}>${reading(x)}</div>`).join("") + `</div>`;
}

const ORDER: Record<string, number> = { GO: 0, WATCH: 1, SKIP: 2 };
/** The keyword table, to try: filter by call, sort by a column, open a row for its trend. */
function tableDemo(all: Sample[]): string {
  const rows = [...all].sort((a, b) => ORDER[a.v.verdict]! - ORDER[b.v.verdict]! || b.v.early - a.v.early).map((x) => {
    const b = x.brief, lead = b.rivals.filter((r) => (r.age ?? 999) <= 120)[0]?.users ?? 0;
    return `<tbody data-call="${x.v.verdict}" data-term="${esc(x.term)}" data-order="${ORDER[x.v.verdict]}" data-age="${b.wave_days ?? 0}" data-n="${b.entrants}" data-users="${lead}">` +
      `<tr class="main"><td><button type="button" class="lprowbtn" aria-expanded="false" translate="no">${esc(x.term)}</button></td><td>${call(x.v.verdict)}</td>` +
      `<td class="n">${ago(b.wave_days)}</td><td class="n hide-s">${num(b.entrants)}</td><td class="n">${num(lead)}</td></tr>` +
      `<tr class="more" hidden><td colspan="5"><p class="lpwhy">${esc(x.v.reasons)}</p>` +
      `<p class="lpfacts">${stat(x.v.status)}<span>Early score <b>${x.v.early}</b></span>${b.days_left === null ? "" : `<span>Days left <b>${num(b.days_left)}</b></span>`}</p>` +
      `<div class="lpchart">${termChart(x.days.map((d) => ({ ...d, status: x.v.status })), num, 560)}</div></td></tr></tbody>`;
  }).join("");
  const th = (key: string, label: string, cls = "") => `<th${cls ? ` class="${cls}"` : ""}><button type="button" data-sort="${key}">${label}</button></th>`;
  return `<figure class="lpdemo lptable" data-table>${SAMPLE_NOTE}` +
    `<div class="seg" role="group" aria-label="Call">` + [["", "All"], ["GO", "Build now"], ["WATCH", "Watch"], ["SKIP", "Skip"]].map(([k, l], i) => `<button type="button" data-filter="${k}" aria-pressed="${i === 0}">${l}</button>`).join("") + `</div>` +
    `<div class="lpscroll"><table><thead><tr>${th("term", "Keyword")}${th("order", "Call")}${th("age", "First extension", "n")}${th("n", "Extensions", "n hide-s")}${th("users", "Leader users", "n")}</tr></thead>${rows}</table></div>` +
    `<p class="lptablefoot">Click a row for its trend</p></figure>`;
}

/** The questions of the agent part, and what an agent with the MCP server would answer from the example keywords. */
function agentDemo(all: Sample[]): string {
  const ranked = [...all].sort((a, b) => ORDER[a.v.verdict]! - ORDER[b.v.verdict]! || b.v.score - a.v.score);
  const best = ranked[0]!, watch = all.find((x) => x.term === "reel captions offline") ?? ranked[2]!;
  const callZh: Record<string, string> = { GO: "现在做", WATCH: "观察", SKIP: "跳过" }, callEn: Record<string, string> = { GO: "Build now", WATCH: "Watch", SKIP: "Skip" };
  const why = (x: Sample, cn: boolean) => esc(cn ? (zh(x.v.reasons) ?? x.v.reasons) : x.v.reasons);
  const both = (en: string, cn: string) => `<div lang="en">${en}</div><div lang="zh-CN">${cn}</div>`;
  const top = (cn: boolean) => `<ol>` + ranked.slice(0, 3).map((x) => `<li><b>${esc(x.term)}</b> ${cn ? callZh[x.v.verdict] : callEn[x.v.verdict]}${cn ? "：" : ": "}${why(x, cn)}</li>`).join("") + `</ol>`;
  const who = watch.brief.rivals.slice(0, 2).map((r) => `${esc(r.name)} (${num(r.users)})`);
  const prompt = prototypePrompt(best.brief).split("\n").slice(0, 9).join("\n");
  const qa: [string, string, string][] = [
    ["Use nichedawn: what should I build this week? Give me the top three terms and why.", "get_week",
      both(`<p>The three best this week:</p>${top(false)}`, `<p>这周最值得做的三个：</p>${top(true)}`)],
    [`Use nichedawn to check the term "${watch.term}". Is it worth building, and who is there already?`, "get_brief",
      both(`<p><b>Watch</b>, not Build now: ${why(watch, false)}.</p><p>Already there: ${who.join(", ")}. ${left(watch.brief)} days are left before it is too old for Build now.</p>`,
        `<p><b>观察</b>，还不到现在做：${why(watch, true)}。</p><p>已经在做的：${who.join("、")}。还剩 ${left(watch.brief)} 天就超出“现在做”的期限。</p>`)],
    ["Get the nichedawn brief for the best GO term today and build a first version of the extension from its prompt.", "get_brief",
      both(`<p>The best is <b>${esc(best.term)}</b>. Its brief comes with this prompt, and I am building from it:</p>`, `<p>最好的是 <b>${esc(best.term)}</b>。它的简报带着这段提示词，我照着开始做：</p>`) + `<pre>${esc(prompt)}\n…</pre>`],
  ];
  return `<figure class="lpdemo lpask" data-pick>${SAMPLE_NOTE}<figcaption>Things to ask</figcaption><ul>` +
    qa.map(([q], i) => `<li><button type="button" data-show="${i}" aria-pressed="${i === 0}" translate="no">${esc(q)}</button></li>`).join("") + `</ul>` +
    qa.map(([, tool, a], i) => `<div class="lpans" data-panel="${i}" translate="no"${i ? " hidden" : ""}><p class="lptool"><span>MCP</span>${tool}</p>${a}</div>`).join("") + `</figure>`;
}

/**
 * The extension part's example: a website with the panel over it. The panel is the extension's own page (built into /panel/, see
 * scripts/build.ts) in a frame, on a made-up website (?sample).
 */
function panelDemo(): string {
  return `<figure class="lpdemo lpbrowser">` +
    `<p class="lpaddr" translate="no">${esc(SAMPLE_SITE)}</p>` +
    `<div class="lpsplit"><div class="lpstore" aria-hidden="true"><i></i><i></i><i></i><i></i></div>` +
    `<iframe class="lppanel" src="${PANEL_PAGE}?sample&amp;site=${SAMPLE_SITE}" title="The Nichedawn extension" loading="lazy"></iframe></div></figure>`;
}

/** t is /data/today.json; scans is days.json: every scan by its day. */
export function landingHtml(tpl: string, t: Today | null, scans: Record<string, ScanMeta> = {}): string {
  const tried = samples();
  const always: Record<string, string> = {
    checkdemo: checkDemo(tried), termdemo: tableDemo(tried), agentdemo: agentDemo(tried), paneldemo: panelDemo(),
  };
  tpl = tpl.replace(/\{\{(checkdemo|termdemo|agentdemo|paneldemo)\}\}/g, (_, k: string) => always[k]!);
  tpl = tpl.replace("{{lookouts}}", lookoutsSvg).replace("{{share}}\n", shareHead("en", ORIGIN).value);
  if (!t || !t.rising.length || !t.n90) return tpl.replace(PROOF, "");
  const days = Object.keys(scans).sort(), scan = scans[days[days.length - 1]] ?? {};
  // the platforms where most launches made it
  const plats = t.platforms.filter((p) => p.n90).sort((a, b) => b.hit / b.n90 - a.hit / a.n90).slice(0, LANDING_PLATFORMS);
  const bar = (p: Today["platforms"][number]) => `<li><span translate="no">${esc(p.label)}</span><b>${num(p.hit)} of ${num(p.n90)}</b></li>`;
  const fill: Record<string, string> = {
    n90: num(t.n90), hit: num(t.hit), hitUsers: num(TODAY.hitUsers), days: String(TODAY.launchDays), day: esc(t.day),
    rising: num(t.rising.length), ids: num(scan.ids ?? 0), new: num(scan.new ?? 0), gone: num(scan.gone ?? 0),
    dawn: dawnSvg(),
    top: esc(scan.top ?? ""), checked: num(scan.checked ?? 0),
    go: num(scan.go ?? 0), watch: num(scan.watch ?? 0), skip: num(scan.skip ?? 0), open: num(t.open.length), platforms: plats.map(bar).join("\n"), rows: t.rising.slice(0, LANDING_ROWS).map(row).join("\n"),
  };
  return tpl.replace(/<!--\/?proof-->/g, "").replace(/\{\{(\w+)\}\}/g, (all, k: string) => fill[k] ?? all);
}

/** The landing page in Chinese (/zh), from the finished English one. */
export const landingZh = (page: string): string => {
  const one = (html: string, re: RegExp) => html.replace(re, (all, a: string, t: string, b: string) => { const to = zh(t); return to === null ? all : a + to + b; });
  let out = toZh(page.replace(shareHead("en", ORIGIN).value, shareHead("zh", ORIGIN).value)).replace('<html lang="en">', '<html lang="zh-CN" class="i18n" data-lang="zh">')
    .replace(`<link rel="canonical" href="${ORIGIN}/">`, `<link rel="canonical" href="${ORIGIN}/zh">`).replace(`property="og:url" content="${ORIGIN}/"`, `property="og:url" content="${ORIGIN}/zh"`);
  for (const p of ['name="description"', 'property="og:title"', 'property="og:description"']) out = one(out, new RegExp(`(<meta ${p} content=")([^"]+)(">)`));
  return out;
};
