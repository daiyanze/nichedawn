/** The sheet a mail or a template is written on: rows above, the subject, the text with its few buttons, and the same thing as it arrives. */
import { MAILING } from "../../src/config";
import { letter, type Letter } from "../../src/mail";
import type { Tongue, Versions, Words } from "../../src/me";
import { effect, Html, onCleanup, signal, type Child, type Signal } from "../../lean";
import { lang } from "../shell/i18n";
import { ic, type IconName } from "./icons";

export const TONGUES: [Tongue, string][] = [["en", "English"], ["zh", "中文"]];
export const written = (w: Words) => !!(w.subject.trim() || w.body.trim());
/** What a list calls it: the subject in the language of the pages, or the other one. */
export const subjectOf = (v: Versions) => v[lang].subject || v.en.subject || v.zh.subject;

/** What keeps a text from being whole: both parts of each language that is begun, and one language at least. */
export const lacks = (v: Versions): string | null => {
  const begun = TONGUES.filter(([l]) => written(v[l]));
  if (!begun.length) return "Nothing is written yet.";
  for (const [l] of begun) for (const part of ["subject", "body"] as const) if (!v[l][part].trim()) return `The ${l === "en" ? "English" : "Chinese"} version has no ${part === "body" ? "text" : "subject"}.`;
  return null;
};

/** Which of the two versions is looked at. n: how many people get each. */
export const TongueSwitch = ({ on, n }: { on: Signal<Tongue>; n?: () => Record<Tongue, number> }) => (
  <span class="adseg" role="group" aria-label="Language">{TONGUES.map(([l, name]) => <button type="button" aria-pressed={() => String(on.value === l)} onClick={() => { on.value = l; }}><span translate="no">{name}</span>{() => n && <span class="mln">{n()[l]}</span>}</button>)}</span>
);

/** The mail as it arrives, as tall as it is. */
export function MailView({ of }: { of: () => { l: Letter; to: { name: string; email: string }; must: boolean } }) {
  // no scripts run in it; the same origin only lets the page read how tall it is
  const frame = <iframe class="mlview" title="Preview" sandbox="allow-same-origin"></iframe> as HTMLIFrameElement;
  const fit = () => { const d = frame.contentDocument?.body; if (d) frame.style.height = `${d.scrollHeight}px`; };
  frame.addEventListener("load", () => { fit(); frame.contentDocument?.querySelector("img")?.addEventListener("load", fit); });
  const seen = new ResizeObserver(fit);
  seen.observe(frame);
  onCleanup(() => seen.disconnect());
  // the mail follows the reader's system; here it follows the page around it
  const dark = document.documentElement.dataset.theme === "dark";
  effect(() => { const { l, to, must } = of(); frame.srcdoc = letter(l, to, must ? null : { page: "#", press: "#" }).html.replace("(prefers-color-scheme:dark)", dark ? "all" : "not all"); });
  return frame;
}

export interface ComposeProps {
  text: Signal<Versions>;
  /** Somebody typed. */
  change: (part: Partial<Versions>) => void;
  /** How many people get each version. */
  n?: () => Record<Tongue, number>;
  /** Beside the two languages. */
  note?: Child;
  /** Whom the preview of a version is for. */
  to: (l: Tongue) => { name: string; email: string };
  must?: () => boolean;
  /** The rows above the subject. */
  rows?: Child;
  /** Beside Write and Preview. */
  tools?: Child;
}

export function Compose(p: ComposeProps) {
  const seeing = signal(false), first = p.text.peek(), on = signal<Tongue>(written(first[lang]) || (!written(first.en) && !written(first.zh)) ? lang : lang === "en" ? "zh" : "en");
  const put = (part: Partial<Words>) => p.change({ [on.peek()]: { ...p.text.peek()[on.peek()], ...part } });
  const subject = <input id="mlsubject" maxlength={MAILING.subject} autocomplete="off" onInput={() => put({ subject: subject.value })} /> as HTMLInputElement;
  const body = <textarea id="mlbody" aria-label="Text" placeholder="Write here" maxlength={MAILING.body} onInput={() => put({ body: body.value })}></textarea> as HTMLTextAreaElement;
  // what is typed is there already; what a template or a saved copy puts in is not
  effect(() => { const { subject: s, body: b } = p.text.value[on.value]; if (subject.value !== s) subject.value = s; if (body.value !== b) body.value = b; });

  /** Puts something in as if it were typed, so that undo takes it out again. */
  const type = (s: string, from: number, to: number) => {
    body.focus();
    body.setSelectionRange(from, to);
    if (!document.execCommand("insertText", false, s)) { body.setRangeText(s, from, to, "end"); put({ body: body.value }); }
  };
  const around = (a: string, z: string, empty: string, pick?: string) => {
    const { selectionStart: from, selectionEnd: to, value } = body, words = value.slice(from, to) || empty;
    type(a + words + z, from, to);
    const at = pick ? from + (a + words + z).indexOf(pick) : from + a.length;
    body.setSelectionRange(at, at + (pick ?? words).length);
  };
  const lines = (mark: string) => {
    const { value } = body, from = value.lastIndexOf("\n", body.selectionStart - 1) + 1, end = value.indexOf("\n", body.selectionEnd), to = end < 0 ? value.length : end;
    const rows = value.slice(from, to).split("\n"), on = rows.every((r) => r.startsWith(mark));
    type(rows.map((r) => (on ? r.slice(mark.length) : mark + r)).join("\n"), from, to);
  };
  const MARKS: [icon: IconName, name: string, run: () => void][] = [
    ["bold", "Bold", () => around("**", "**", "text")], ["heading", "Heading", () => lines("# ")], ["list", "List", () => lines("- ")],
    ["link", "Link", () => around("[", "](https://)", "text", "https://")], ["user", "The person's name", () => { type("{name}", body.selectionStart, body.selectionEnd); }],
  ];

  return (
    <div class="mlsheet">
      <div class="mlbar">
        <span class="adseg" role="group" aria-label="View"><button type="button" aria-pressed={() => String(!seeing.value)} onClick={() => { seeing.value = false; }}>Write</button><button type="button" aria-pressed={() => String(seeing.value)} onClick={() => { seeing.value = true; }}>Preview</button></span>
        <span class="mltools">{p.tools}</span>
      </div>
      {p.rows}
      <div class="mlrow"><span class="mllabel">Language</span><div class="mltongue"><TongueSwitch on={on} n={p.n} />{p.note}</div></div>
      <div class="mlrow"><label for="mlsubject">Subject</label>{subject}</div>
      <div hidden={() => seeing.value}>
        <div class="mlmarks" role="toolbar" aria-label="Format">{MARKS.map(([icon, name, run]) => <button type="button" aria-label={name} title={name} onMouseDown={(e: Event) => e.preventDefault()} onClick={run}><Html html={ic(icon)} /></button>)}</div>
        {body}
      </div>
      {() => seeing.value && <MailView of={() => ({ l: { lang: on.value, ...p.text.value[on.value] }, to: p.to(on.value), must: !!p.must?.() })} />}
    </div>
  );
}
