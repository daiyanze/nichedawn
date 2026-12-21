/** Find terms concentrated in recently launched extensions. */
import type { Candidate, Item } from "./types";

const STOP = new Set(
  "for the and with your to of in on by a an ai - & pro free extension chrome tool tools new best easy simple app web browser online page tab".split(" "),
);
const SPAM = ["theme", "wallpaper", "new tab", "vpn", "adblock", "ad block", "game", "hd "];
const CATS = new Set(["productivity", "make_chrome_yours", "lifestyle"]);

/**
 * Words that join others and name nothing: a term may not start or end with one ("stickers con", "cho youtube",
 * "that lives", "clip any"). English and the languages whose names the store shows most often.
 */
export const EDGE = new Set(("a an the for to from of in on at by as and or with that it its any no vs before you your my is " +
  "con de del la le les el los las para por pour per avec sans und mit e y da do du des en et il di cho và sem sin " +
  "non official unofficial officiel oficial").split(" "));

/** Marks that end one part of a name and start another: "Exporter: Save Chats", "X, TikTok & Instagram", "Tool - Free". */
const BREAK = /\s+[-–—]\s+|[:|,;&+!?()[\]{}/\\·•–—"“”«»]+/u;

/** True when two words are one word twice: "filler fill", "image saver save", "tab tabs". */
function sameStem(a: string, b: string): boolean {
  if (a === b) return true;
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  return s.length >= 3 && (l.startsWith(s) || (s.length >= 4 && l.slice(0, 4) === s.slice(0, 4)));
}

/**
 * The words of a name and its runs of two and three words. A run stops at a mark between parts of the name
 * (colon, comma, ampersand, a dash between spaces, brackets), so words that only sit next to each other across
 * two parts never make a term. A word with a letter outside a to z ("phụ", "für") is a break too, not cut
 * into pieces: its ASCII fragments ("ph", "f r") made terms that are not words. A run of two or three may not
 * start or end with a joining word, and may not hold the same word twice.
 */
export function grams(name: string | null): Set<string> {
  const runs: string[][] = [];
  for (const part of (name ?? "").toLowerCase().split(BREAK)) {
    runs.push([]);
    for (const w of part.split(/[^\p{L}\p{N}.]+/u)) {
      const t = w.replace(/^\.+|\.+$/g, "");
      if (!t) continue;
      if (/^[a-z0-9][a-z0-9.]*$/.test(t)) runs[runs.length - 1].push(t);
      else if (runs[runs.length - 1].length) runs.push([]);
    }
  }
  const g = new Set<string>();
  for (const t of runs) {
    for (const w of t) if (!STOP.has(w) && !EDGE.has(w) && w.length > 3) g.add(w);
    for (const k of [2, 3]) {
      next: for (let i = 0; i + k <= t.length; i++) {
        const w = t.slice(i, i + k);
        const a = w[0], z = w[k - 1];
        if (STOP.has(a) || STOP.has(z) || EDGE.has(a) || EDGE.has(z)) continue;
        if ((a.length < 2 && a !== "x") || (z.length < 2 && z !== "x")) continue;
        for (let p = 0; p < k; p++) for (let q = p + 1; q < k; q++) if (sameStem(w[p], w[q])) continue next;
        g.add(w.join(" "));
      }
    }
  }
  return g;
}

/**
 * `oldCounts`: how many older extensions carry each term, counted elsewhere (the whole store's names);
 * added to the old ones found in `its`.
 */
export function find(its: Item[], now = Date.now() / 1000, newDays = 45, oldDays = 90, minItems = 3, oldCounts?: Map<string, number>): Candidate[] {
  const old = new Map<string, number>(oldCounts);
  const neu = new Map<string, Item[]>();
  for (const x of its) {
    if (!x.created) continue;
    const n = (x.name ?? "").toLowerCase();
    if (SPAM.some((s) => n.includes(s))) continue;
    if (!CATS.has((x.cat ?? "").split("/")[0])) continue;
    const age = (now - x.created) / 86400;
    const g = grams(x.name);
    if (age > oldDays) for (const k of g) old.set(k, (old.get(k) ?? 0) + 1);
    else if (age <= newDays) for (const k of g) (neu.get(k) ?? neu.set(k, []).get(k)!).push(x);
  }
  const res: Candidate[] = [];
  for (const [k, v] of neu) {
    const pubs = new Set(v.map((a) => a.pub?.id || a.site || a.id));
    const o = old.get(k) ?? 0;
    if (v.length >= minItems && pubs.size >= Math.min(3, minItems) && o <= v.length / 3) {
      const ages = v.map((a) => Math.trunc((now - a.created!) / 86400)).sort((a, b) => a - b);
      res.push({
        term: k,
        n_new: v.length,
        n_old: o,
        users: v.reduce((s, a) => s + (a.users ?? 0), 0),
        top: Math.max(...v.map((a) => a.users ?? 0)),
        first_days_ago: ages[ages.length - 1],
        last_days_ago: ages[0],
        examples: [...v].sort((a, b) => (b.users ?? 0) - (a.users ?? 0)).slice(0, 3).map((a) => a.name.slice(0, 60)),
      });
    }
  }
  res.sort((a, b) => b.users - a.users || b.n_new - a.n_new);
  return res;
}
