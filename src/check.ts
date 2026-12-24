/** Statistics for one term over the extensions found for it. */
import type { Item, Row, Stat } from "./types";

export const toks = (s: string | null | undefined) => (s ?? "").toLowerCase().match(/[a-z0-9.]+/g) ?? [];

/** True when the set holds the word, alone or as a plural: "tab" is in "tabs", not in "table" or "stab". */
export const hasWord = (set: Set<string>, w: string) =>
  set.has(w) || set.has(w + "s") || set.has(w + "es") || (w.length > 3 && w.endsWith("s") && set.has(w.slice(0, -1)));

/** True when every word of the term is a word of the text (`words` as toks() gives them). */
export const hasAll = (words: Set<string>, qt: string[]) => qt.every((t) => hasWord(words, t));

/** hasAll on space-joined words, for one-off tests where making a set costs more than it saves. */
export function hasAllIn(text: string, qt: string[]): boolean {
  const t = ` ${text} `;
  return qt.every((w) => t.includes(` ${w} `) || t.includes(` ${w}s `) || t.includes(` ${w}es `) || (w.length > 3 && w.endsWith("s") && t.includes(` ${w.slice(0, -1)} `)));
}

/** True when the words of the term stand in a row in the text (space-joined toks()), the last one maybe plural. */
export function hasPhrase(text: string, qt: string[]): boolean {
  const t = ` ${text} `, p = ` ${qt.join(" ")}`;
  return t.includes(p + " ") || t.includes(p + "s ") || t.includes(p + "es ");
}

export function stat(q: string, its: Item[], now = Date.now() / 1000): Stat {
  const qt = toks(q);
  const rows: Row[] = its.map((x) => {
    const n = new Set(toks(x.name));
    const d = new Set(toks(`${x.name ?? ""} ${x.desc ?? ""}`));
    return {
      id: x.id,
      name: x.name,
      users: x.users ?? 0,
      age: x.created ? Math.trunc((now - x.created) / 86400) : null,
      rel: hasAll(d, qt),
      reln: hasAll(n, qt),
      site: x.site,
      pub: x.pub?.id ?? null,
    };
  });
  const R = rows.filter((r) => r.rel);
  const neu = R.filter((r) => r.age !== null && r.age <= 120);
  const ages = R.map((r) => r.age).filter((a): a is number => a !== null);
  return {
    q,
    n: rows.length,
    n_rel: R.length,
    max_rel: Math.max(0, ...R.map((r) => r.users)),
    big_rel: R.filter((r) => r.users >= 10000).length,
    max_all: Math.max(0, ...rows.map((r) => r.users)),
    n_new: neu.length,
    new_users: neu.reduce((s, r) => s + r.users, 0),
    new_max: Math.max(0, ...neu.map((r) => r.users)),
    min_age: ages.length ? Math.min(...ages) : null,
    rows,
  };
}

/** Relevant extensions launched in the last maxAge days, biggest first. */
export function entrants(s: Stat, maxAge = 120): Row[] {
  return s.rows.filter((r) => r.rel && r.age !== null && r.age <= maxAge).sort((a, b) => b.users - a.users);
}
