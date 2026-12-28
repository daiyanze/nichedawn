/**
 * Extensions by the words of their name, without walking the 410,000 rows of `items`: D1 answers one query at a time, and a search that finds
 * little had to look at every row while everybody else waited (docs/operations.md, "Load test"). The names are files the build writes
 * (names/full-*.txt, the biggest extensions first, and names/left.txt with those that left the store), and names/grams.bin says which files can
 * hold a word at all: for every two and three letters in a row, one bit for each file. A word nobody uses is then in no file, one that is
 * everywhere is found in the first, and D1 is only asked for the rows of the ones found, by id. No requests here, so it can be tested.
 */
import { NAMING } from "./config";

/** Files a bit is kept for: those of the names, and after them the one of what left the store. */
const FILES = 64;
/** Which of the slots a piece of a word has. Two pieces can share one: a file is then read for nothing, never missed. */
function slot(piece: string): number {
  let h = 2166136261;
  for (let i = 0; i < piece.length; i++) h = Math.imul(h ^ piece.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  return ((Math.imul(h, 2246822519) ^ (h >>> 13)) >>> 0) % NAMING.slots;
}
/** Two and three letters in a row, as a word of two letters is looked for by the first and a longer one by the second. */
const pieces = (word: string, size = word.length > 2 ? 3 : word.length) => Array.from({ length: word.length - size + 1 }, (_, i) => word.slice(i, i + size));

/** The bits for the files of names, each made of the lines of fullNames (naming.ts). */
export function gramsOf(files: string[]): Uint8Array {
  if (files.length > FILES) throw new Error(`grams.bin has bits for ${FILES} files.`);
  const out = new Uint8Array(NAMING.slots * (FILES / 8));
  for (const [k, text] of files.entries()) {
    const seen = new Set<string>();
    for (const line of text.toLowerCase().split("\n"))
      for (const w of nameIn(line).split(/\s+/)) if (w.length > 1) for (const size of [2, 3]) if (w.length >= size) for (const p of pieces(w, size)) seen.add(p);
    for (const p of seen) out[slot(p) * (FILES / 8) + (k >> 3)]! |= 1 << (k & 7);
  }
  return out;
}
const nameIn = (line: string) => line.slice(line.indexOf("\t", line.indexOf("\t") + 1) + 1);

/** The files that can hold a name with every one of these words (lower case), in order. */
export function filesWith(grams: Uint8Array, words: string[]): number[] {
  const has = new Uint8Array(FILES / 8).fill(255);
  for (const p of words.flatMap((w) => pieces(w))) for (let i = 0, at = slot(p) * has.length; i < has.length; i++) has[i]! &= grams[at + i]!;
  return Array.from({ length: FILES }, (_, k) => k).filter((k) => has[k >> 3]! & (1 << (k & 7)));
}

/** Ids of the first `most` lines whose name has every word. */
export function idsIn(text: string, words: string[], most: number): string[] {
  const low = text.toLowerCase(), out: string[] = [], [first, ...rest] = [...words].sort((a, b) => b.length - a.length);
  for (let at = low.indexOf(first!); at >= 0 && out.length < most; ) {
    const start = low.lastIndexOf("\n", at) + 1, end = low.indexOf("\n", at) < 0 ? low.length : low.indexOf("\n", at), line = low.slice(start, end), name = nameIn(line);
    if (name.includes(first!) && rest.every((w) => name.includes(w))) out.push(line.slice(0, line.indexOf("\t")));
    at = low.indexOf(first!, end);
  }
  return out;
}

/** The files as the Worker reads them. full: how many there are, the last one being what left the store. A file that is not there is null. */
export interface NameFiles { full: number; grams: Uint8Array; text: (k: number) => Promise<string | null> }
/** The ids to ask D1 for: the biggest with every word, and those that left the store beside them, `most` of each. null: a file could not be read. */
export async function idsWith(files: NameFiles, words: string[], most: number): Promise<string[] | null> {
  const left = files.full - 1, all = filesWith(files.grams, words).filter((k) => k <= left), listed = all.filter((k) => k !== left), out: string[] = [];
  const gone = all.includes(left) ? files.text(left) : Promise.resolve("");
  for (let i = 0; i < listed.length && out.length < most; i += NAMING.atOnce) {
    for (const text of await Promise.all(listed.slice(i, i + NAMING.atOnce).map(files.text))) {
      if (text === null) return null;
      out.push(...idsIn(text, words, most - out.length));
    }
  }
  const old = await gone;
  return old === null ? null : [...out, ...idsIn(old, words, most)];
}
