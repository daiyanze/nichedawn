/**
 * The scan's reasons for Build now and Watch as one sentence for people. The rules (judge.ts) keep them as a list joined with
 * "; ", which other code reads and which is stored for every day, so the words are put together only where they are shown.
 * What decides comes first, then the size of the biggest new extension. Its Chinese is in web/shell/zh.ts.
 */
import type { Alert } from "./alerts";

const n = (x: string) => Number(x).toLocaleString("en-US");

/** The sentence, or the reasons as they came when they are not of this shape (a Skip, or a day judged by the first rules). */
export function whyText(reasons: string): string {
  let growing = 0, age: string | null = null, leader: string | null = null, late = false;
  const but: string[] = [];
  for (const part of reasons.split("; ")) {
    let m: RegExpMatchArray | null;
    if ((m = part.match(/^growing: (\d+) publishers? with /))) growing = Number(m[1]);
    else if ((m = part.match(/^first entrant (\d+) days ago$/))) age = m[1];
    else if ((m = part.match(/^leader (\d+) users, (\d+)\/day$/))) leader = `the biggest new one has ${n(m[1])} users (+${n(m[2])} a day)`;
    else if (/^more than \d+ days old$/.test(part)) late = true;
    else if ((m = part.match(/^one already has (\d+)\+ users$/))) but.push(`one already has ${n(m[1])}+ users`);
    else if (part === "most entrants have almost no users") but.push("most of the others have almost no users");
    else if (part.startsWith("needs a device to test: ")) but.push("it needs a device to test");
    else if (part !== "only one is growing") return reasons;
  }
  if (!growing || age === null || !leader) return reasons;
  if (late) but.unshift(`the first came out ${n(age)} days ago`);
  const who = growing === 1 ? "Only one publisher has a growing extension" : `${n(String(growing))} publishers have growing extensions`;
  if (!but.length) return `${who}: ${leader}, and the first came out ${age === "0" ? "today" : `${n(age)} ${age === "1" ? "day" : "days"} ago`}.`;
  const list = but.length > 1 ? `${but.slice(0, -1).join(", ")} and ${but[but.length - 1]}` : but[0];
  return `${who}${growing > 1 ? ", but" : but.length > 1 ? "," : ", and"} ${list}; ${leader}.`;
}

/** An alert with its text as people read it; an opening's text is a sentence already. */
export const saidAlert = (a: Alert): Alert => (a.kind === "GO" || a.kind === "WATCH" ? { ...a, text: whyText(a.text) } : a);
