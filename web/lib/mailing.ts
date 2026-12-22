/** What is kept of a mail being written while its writer goes to choose people on another page and comes back: who gets it, and the draft. */
import type { MailDraft } from "../../src/me";
import { signal } from "../../lean";

const KEY = "mailTo";
const read = (): string[] => { try { const v: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; } catch { return []; } };

/** The ids of the people chosen. A reload keeps them, a closed tab does not. */
export const chosen = signal<ReadonlySet<string>>(new Set(read()));
// no effect: this file is first read while a page draws, and an effect made then would end with that page
const keep = (s: ReadonlySet<string>) => { chosen.value = s; try { sessionStorage.setItem(KEY, JSON.stringify([...s])); } catch { /* kept until the page is closed */ } };
export const choose = (ids: Iterable<string>, on: boolean) => {
  const s = new Set(chosen.peek());
  for (const id of ids) if (on) s.add(id); else s.delete(id);
  keep(s);
};
export const chooseNobody = () => keep(new Set());

export const blank = (): MailDraft => ({ lang: "en", subject: "", body: "", must: false });
export const draft = signal<MailDraft>(blank());

/** Something a template left to be filled in: words in capitals, or 【...】. The first one, or null. */
export const gapIn = (s: string): string | null => /【[^】]*】|\b(?:[A-Z]{4,}|TO)(?: [A-Z]{2,})*\b/.exec(s.replace(/https?:\/\/\S+/g, ""))?.[0] ?? null;
