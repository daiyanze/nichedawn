/**
 * The landing page (/): web/landing/index.html with the latest scan's numbers and the hero's picture written into it by the build, so
 * the page is plain HTML a search engine reads without running anything. The part between <!--proof--> and
 * <!--/proof--> shows real numbers and extensions from the latest scan; a build with no data leaves those parts out.
 */
import { TODAY, type Today } from "./today";
import { prototypePrompt, type Brief } from "./brief";
import { samples, type Sample } from "./sample";
import { statusCls, termChart } from "../web/components/termchart";
import { zh } from "../web/shell/zh";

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
export const LANDING_SPARKS = 5;

/**
 * A meerkat standing with its feet at x,y, drawn the way the logo draws its face: a domed head, round ears in a
 * darker shade, black oval eyes with a highlight, a white muzzle and rounded paws. Head and body are about the same
 * size. The three differ in coat, size and pose only.
 */
interface Kat { body: string; ear: string; belly: string; turn: number; tilt: number; pose: "stand" | "point" | "sit" }
/** Where each stands (x, size, mirrored or not) and how it looks: two left of the sun, the tall one right of it. */
const KATS: [number, number, boolean, Kat][] = [
  [46, 1.9, false, { body: "#f2cf9c", ear: "#c99a5b", belly: "#fff3e0", turn: 1.2, tilt: -7, pose: "sit" }],
  [118, 2.35, false, { body: "#d99a5b", ear: "#a36a33", belly: "#f3d2a8", turn: 1.6, tilt: -4, pose: "point" }],
  [582, 2.9, true, { body: "#ff7a1a", ear: "#c9540a", belly: "#ffc089", turn: 1.4, tilt: 3, pose: "stand" }],
];
const r1 = (n: number) => Math.round(n * 10) / 10;
function kat(x: number, y: number, k: number, flip: boolean, o: Kat): string {
  const { body: B, ear: E, belly: L, turn: t } = o, sit = o.pose === "sit", H = sit ? 14 : 23, w = sit ? 10.5 : 8.6;
  // paws are the logo's: rounded, in the coat's colour, edged in the page's colour so they read against the body
  const paw = (px: number, py: number, rot = 0) => `<rect x="${px - 3.6}" y="${py - 4.2}" width="7.2" height="8.4" rx="3.6" fill="${B}" stroke="var(--surface-1)" stroke-width=".9"${rot ? ` transform="rotate(${rot} ${px} ${py})"` : ""}/>`;
  const tail = `<path d="M${sit ? 9 : -8} -3q${sit ? 16 : -16} 3 ${sit ? 22 : -22} -8" fill="none" stroke="${B}" stroke-width="3.4" stroke-linecap="round"/>`;
  const held = sit ? `<rect x="-5.2" y="-14.6" width="10.4" height="10.4" rx="2.3" fill="#ff7a1a" stroke="var(--surface-1)" stroke-width=".8" transform="rotate(8 0 -9.4)"/>` : "";
  const arms = sit ? held + paw(-5.6, -8) + paw(5.6, -8)
    : o.pose === "point" ? paw(-4.6, -H + 10) + `<path d="M${w - 2} ${-H + 5}L${w + 9} ${-H - 3}" stroke="var(--surface-1)" stroke-width="7.4" stroke-linecap="round"/><path d="M${w - 2} ${-H + 5}L${w + 9} ${-H - 3}" stroke="${B}" stroke-width="5.6" stroke-linecap="round"/>`
    : paw(-4.6, -H + 10) + paw(4.6, -H + 10);
  return `<g transform="translate(${x} ${y}) scale(${flip ? -k : k} ${k})">${tail}<ellipse cx="-5.5" cy="-1.4" rx="5" ry="2.6" fill="${B}"/><ellipse cx="5.5" cy="-1.4" rx="5" ry="2.6" fill="${B}"/>` +
    `<path d="M${-w} -2V${-H - 4}H${w}V-2a${w} 3 0 0 1 ${-2 * w} 0z" fill="${B}"/><ellipse cx="0" cy="${r1(-H * 0.45)}" rx="${r1(w * 0.58)}" ry="${r1(H * 0.4)}" fill="${L}"/>` +
    `<g transform="translate(0 ${-H}) rotate(${o.tilt})"><circle cx="-12" cy="-16" r="3.2" fill="${E}"/><circle cx="12" cy="-16" r="3.2" fill="${E}"/>` +
    `<path d="M-12.5 -5V-14a12.5 12.5 0 0 1 25 0V-5a12.5 8 0 0 1 -25 0z" fill="${B}"/>` +
    `<ellipse cx="${r1(-5.2 + t)}" cy="-14" rx="4" ry="4.8" fill="#0b0b0b"/><ellipse cx="${r1(5.2 + t)}" cy="-14" rx="4" ry="4.8" fill="#0b0b0b"/>` +
    `<circle cx="${r1(-4.4 + t * 1.3)}" cy="-15" r="1.5" fill="#fff"/><circle cx="${r1(6 + t * 1.3)}" cy="-15" r="1.5" fill="#fff"/>` +
    `<ellipse cx="${r1(t * 1.5)}" cy="-6" rx="4.6" ry="3.6" fill="#fff"/><ellipse cx="${r1(t * 1.8)}" cy="-7.4" rx="1.8" ry="1.3" fill="#0b0b0b"/></g>` +
    arms + `</g>`;
}

/**
 * The footer's picture: the ground with a row of burrows, a meerkat on watch in most of them, each as far out as it
 * dares, and what one of them brought home beside the empty one. Each ducks or rises now and then at its own pace.
 * It is decoration, so it says nothing to a screen reader. Like the hero it is drawn from a fixed sequence.
 */
export function lookoutsSvg(): string {
  let seed = 97;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const W = 1120, H = 150, gy = 112;
  const cream = KATS[0][3], brown = KATS[1][3], orange = KATS[2][3], up = (o: Kat): Kat => ({ ...o, pose: "stand" });
  // where the burrow is, how wide, who is in it, how far below the ground its feet are, and how far it moves (down is more)
  const holes: [number, number, Kat | null, number, number, boolean][] = [
    [112, 1.5, up(cream), 26, 16, false], [325, 1.7, up(brown), 40, -18, false], [560, 1.9, up(orange), 12, 22, false],
    [795, 1.5, null, 0, 0, false], [1000, 1.4, up(brown), 24, 14, true],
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
    (o ? `<g clip-path="url(#lk${i})"><g class="peek" style="--h:${move}px;--d:${r1(7 + rnd() * 5)}s;--o:${r1(-rnd() * 9)}s">${kat(x, gy + r1(deep * k), k, flip, o)}</g></g>` : "")).join("");
  const loot = [[0, 0, -8], [15, 2, 10], [8, -12, 4]].map(([dx, dy, rot]) => `<rect x="${838 + dx! - 6}" y="${gy - 8 + dy! - 6}" width="12" height="12" rx="2.6" fill="#ff7a1a" transform="rotate(${rot} ${838 + dx!} ${gy - 8 + dy!})"/>`).join("");
  return `<svg class="footart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs>${clips}</defs>` +
    `<g stroke="currentColor" stroke-opacity=".4" stroke-width="1.2" stroke-linecap="round">${grass}</g><path d="M0 ${gy}H${W}" stroke="currentColor" stroke-width="1.5"/>` +
    `<g fill="currentColor">${stones}</g>${burrows}${loot}</svg>`;
}

/**
 * The hero's picture: a sun rising over the horizon, built of small tiles, an extension each, with the extensions
 * taking off today floating above it in the accent (each named, and a link to its page), an acacia far off on the
 * horizon, and three meerkats watching.
 * It is drawn in the page's own text colour on the page's own background. A third of the tiles twinkle and the
 * floating ones bob, each at its own pace. The shades and paces come from a fixed sequence, so the same build
 * draws the same picture.
 */
export function dawnSvg(rising: Today["rising"]): string {
  let seed = 97;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cx = 292, gy = 330, cy = gy - 48, R = 152, step = 16, z = 13, glyphs = ["", `<circle r="2.6"/>`, `<rect x="-2.6" y="-1.1" width="5.2" height="2.2" rx=".8"/>`, `<path d="M-2.6 2.6L0-2.6l2.6 5.2z"/>`];
  let tiles = "";
  for (let y = gy - step / 2 - 2; y > cy - R - 8; y -= step) for (let x = cx - R + 4; x <= cx + R; x += step) {
    const d = Math.hypot(x - cx, y - cy);
    if (d > R) continue;
    const op = r1(Math.min(1, 0.36 + 0.55 * rnd() * (1.6 - d / R))), g = glyphs[Math.floor(rnd() * 4)];
    const tw = rnd() < 0.34 ? ` class="tw" style="--d:${r1(2.4 + rnd() * 3.6)}s;--o:${r1(-rnd() * 6)}s"` : "";
    tiles += `<g transform="translate(${r1(x)} ${r1(y)})"><g${tw}><rect x="${-z / 2}" y="${-z / 2}" width="${z}" height="${z}" rx="2.9" opacity="${op}"/>${g ? `<g class="gl">${g}</g>` : ""}</g></g>`;
  }
  const spots: [number, number, number][] = [[-70, -16, -12], [6, -32, 8], [84, -12, 20], [-140, 40, -20], [144, 46, 14]];
  // each floating tile carries its extension's name and users, set on the side away from the sun
  const short = (s: string) => (s.length > 18 ? s.slice(0, 17).trimEnd() + "…" : s);
  const sparks = rising.slice(0, LANDING_SPARKS).map((x, i) => {
    const [dx, dy, rot] = spots[i], sx = cx + dx, sy = cy - R + dy, side = dx < -40 ? -1 : dx > 40 ? 1 : 0;
    const tx = sx + side * 14, ty = side ? sy - 1 : sy - 26, anchor = side < 0 ? "end" : side > 0 ? "start" : "middle";
    return `<a href="/app/item?id=${esc(x.id)}" style="--i:${i};--d:${r1(3 + rnd() * 2)}s"><title>${esc(x.name)}, ${num(x.users)} users</title><g transform="translate(${sx} ${sy}) rotate(${rot})"><rect x="-8" y="-8" width="16" height="16" rx="3.5" fill="#ff7a1a"/></g>` +
      `<text x="${tx}" y="${ty}" text-anchor="${anchor}"><tspan class="nm" translate="no">${esc(short(x.name))}</tspan><tspan class="us" x="${tx}" dy="13">${num(x.users)} users</tspan></text></a>`;
  }).join("");
  // an acacia far off on the horizon, its crown made of the same tiles
  const crown = [[-27, 0], [-18, 0], [-9, 0], [0, 0], [9, 0], [18, 0], [27, 0], [-13.5, -9], [-4.5, -9], [4.5, -9], [13.5, -9], [36, 0]]
    .map(([ax, ay]) => `<rect x="${506 + ax - 3.5}" y="${gy - 62 + ay - 3.5}" width="7" height="7" rx="1.6" opacity="${r1(0.35 + rnd() * 0.45)}"/>`).join("");
  const tree = `<g class="lptree"><path d="M506 ${gy}V${gy - 40}M506 ${gy - 30}L486 ${gy - 54}M506 ${gy - 38}L528 ${gy - 55}M506 ${gy - 40}V${gy - 56}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-opacity=".6"/><g fill="currentColor">${crown}</g></g>`;
  let grass = "";
  for (let i = 0; i < 40; i++) {
    const x = r1(6 + rnd() * 640), h = r1(4 + rnd() * 9), lean = r1((rnd() - 0.5) * 5);
    if (x < 160 || (x > 496 && x < 516) || x > 550) continue;
    grass += `<path d="M${x} ${gy}l${lean} ${-h}"/>`;
  }
  return `<svg viewBox="0 56 652 286" role="img" aria-label="A sun built of small tiles rises over the horizon while three meerkats watch">` +
    `<g class="lpsun">${tiles}</g><g class="lpsparks">${sparks}</g><path d="M0 ${gy}H652" stroke="currentColor" stroke-width="1.5"/>${tree}` +
    `<g stroke="currentColor" stroke-opacity=".45">${grass}</g>${[KATS[1], KATS[0], KATS[2]].map(([x, k, flip, o]) => kat(x, gy, k, flip, o)).join("")}</svg>`;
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
      both(`<p><b>Watch</b>, not Build now: ${why(watch, false)}.</p><p>Already there: ${who.join(", ")}. About ${left(watch.brief)} days are left to be early.</p>`,
        `<p><b>观察</b>，还不到现在做：${why(watch, true)}。</p><p>已经在做的：${who.join("、")}。大约还剩 ${left(watch.brief)} 天算早。</p>`)],
    ["Get the nichedawn brief for the best GO term today and build a first version of the extension from its prompt.", "get_brief",
      both(`<p>The best is <b>${esc(best.term)}</b>. Its brief comes with this prompt, and I am building from it:</p>`, `<p>最好的是 <b>${esc(best.term)}</b>。它的简报带着这段提示词，我照着开始做：</p>`) + `<pre>${esc(prompt)}\n…</pre>`],
  ];
  return `<figure class="lpdemo lpask" data-pick>${SAMPLE_NOTE}<figcaption>Things to ask</figcaption><ul>` +
    qa.map(([q], i) => `<li><button type="button" data-show="${i}" aria-pressed="${i === 0}" translate="no">${esc(q)}</button></li>`).join("") + `</ul>` +
    qa.map(([, tool, a], i) => `<div class="lpans" data-panel="${i}" translate="no"${i ? " hidden" : ""}><p class="lptool"><span>MCP</span>${tool}</p>${a}</div>`).join("") + `</figure>`;
}

/** The keyword the side panel on the page is shown for: one of the made-up ones (sample.ts). */
export const PANEL_TERM = "lumen chat export";
/**
 * The side panel part's example: a store search with the panel beside it. The panel is the extension's own page
 * (built into /panel/, see scripts/build.ts) in a frame, showing what it shows for that search, on the page's
 * made-up keywords and not the scan's (?sample).
 */
function panelDemo(): string {
  const addr = `chromewebstore.google.com/search/${PANEL_TERM}`;
  return `<figure class="lpdemo lpbrowser">` +
    `<p class="lpaddr" translate="no">${esc(addr)}</p>` +
    `<div class="lpsplit"><div class="lpstore" aria-hidden="true"><i></i><i></i><i></i><i></i></div>` +
    `<iframe class="lppanel" src="/panel/sidepanel.html?sample&amp;url=${encodeURIComponent("https://" + addr)}" title="The Nichedawn side panel" loading="lazy"></iframe></div></figure>`;
}

/** t is /data/today.json; scans is days.json: every scan by its day. */
export function landingHtml(tpl: string, t: Today | null, scans: Record<string, ScanMeta> = {}): string {
  const tried = samples();
  const always: Record<string, string> = {
    checkdemo: checkDemo(tried), termdemo: tableDemo(tried), agentdemo: agentDemo(tried), paneldemo: panelDemo(),
  };
  tpl = tpl.replace(/\{\{(checkdemo|termdemo|agentdemo|paneldemo)\}\}/g, (_, k: string) => always[k]!);
  tpl = tpl.replace("{{lookouts}}", lookoutsSvg);
  if (!t || !t.rising.length || !t.n90) return tpl.replace(PROOF, "");
  const days = Object.keys(scans).sort(), scan = scans[days[days.length - 1]] ?? {};
  // the platforms where most launches made it
  const plats = t.platforms.filter((p) => p.n90).sort((a, b) => b.hit / b.n90 - a.hit / a.n90).slice(0, LANDING_PLATFORMS);
  const bar = (p: Today["platforms"][number]) => `<li><span translate="no">${esc(p.label)}</span><b>${num(p.hit)} of ${num(p.n90)}</b></li>`;
  const fill: Record<string, string> = {
    n90: num(t.n90), hit: num(t.hit), hitUsers: num(TODAY.hitUsers), days: String(TODAY.launchDays), day: esc(t.day),
    rising: num(t.rising.length), ids: num(scan.ids ?? 0), new: num(scan.new ?? 0), gone: num(scan.gone ?? 0),
    dawn: dawnSvg(t.rising), top: esc(scan.top ?? ""), checked: num(scan.checked ?? 0),
    go: num(scan.go ?? 0), watch: num(scan.watch ?? 0), skip: num(scan.skip ?? 0), open: num(t.open.length), platforms: plats.map(bar).join("\n"), rows: t.rising.slice(0, LANDING_ROWS).map(row).join("\n"),
  };
  return tpl.replace(/<!--\/?proof-->/g, "").replace(/\{\{(\w+)\}\}/g, (all, k: string) => fill[k] ?? all);
}
