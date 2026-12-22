/** What the mail pages share: the people chosen on the People page and the mail they are for, and the save that is on its way. */
import { signal } from "../../lean";

const KEY = "mailTo";
interface Kept { ids: string[]; mail: string | null }
const read = (): Kept => { try { const v = JSON.parse(sessionStorage.getItem(KEY) ?? "") as Kept; return { ids: v.ids.filter((x) => typeof x === "string"), mail: v.mail }; } catch { return { ids: [], mail: null }; } };
const was = read();

/** The ids of the people chosen. A reload keeps them, a closed tab does not. */
export const chosen = signal<ReadonlySet<string>>(new Set(was.ids));
/** The mail they are chosen for, when somebody came from it. */
export const choosingFor = signal<string | null>(was.mail);
// no effect: this file is first read while a page draws, and an effect made then would end with that page
export const setChosen = (ids: Iterable<string>, mail = choosingFor.peek()) => {
  chosen.value = new Set(ids);
  choosingFor.value = mail;
  try { sessionStorage.setItem(KEY, JSON.stringify({ ids: [...chosen.peek()], mail })); } catch { /* kept until the page is closed */ }
};
export const choose = (ids: Iterable<string>, on: boolean) => {
  const s = new Set(chosen.peek());
  for (const id of ids) if (on) s.add(id); else s.delete(id);
  setChosen(s);
};

let saving: Promise<unknown> = Promise.resolve();
/** A page that is left saves on its way out; the next one waits for that before it reads. */
export const savingNow = (p: Promise<unknown>) => { saving = p.catch(() => {}); return p; };
export const saved = () => saving;

/** The mail that was just sent from its page: the page it goes to begins the sending. */
export const begun = { id: "" };

/** Something a template left to be filled in: words in capitals, or 【...】. The first one, or null. */
export const gapIn = (s: string): string | null => /【[^】]*】|\b(?:[A-Z]{4,}|TO)(?: [A-Z]{2,})*\b/.exec(s.replace(/https?:\/\/\S+/g, ""))?.[0] ?? null;
