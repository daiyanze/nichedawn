/** The sheet a mail or a template is written on: rows above, the subject, the text with its few buttons, and the same thing as it arrives. */
import { MAILING } from "../../src/config";
import { letter, type Letter } from "../../src/mail";
import { effect, Html, onCleanup, signal, type Child, type Signal } from "../../lean";
import { ic, type IconName } from "./icons";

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
  text: Signal<Letter>;
  /** Somebody typed. */
  change: (part: Partial<Letter>) => void;
  /** Whom the preview is for. */
  to: () => { name: string; email: string };
  must?: () => boolean;
  /** The rows above the subject. */
  rows?: Child;
  /** Beside Write and Preview. */
  tools?: Child;
}

export function Compose(p: ComposeProps) {
  const seeing = signal(false);
  const subject = <input id="mlsubject" maxlength={MAILING.subject} autocomplete="off" onInput={() => p.change({ subject: subject.value })} /> as HTMLInputElement;
  const body = <textarea id="mlbody" aria-label="Text" placeholder="Write here" maxlength={MAILING.body} onInput={() => p.change({ body: body.value })}></textarea> as HTMLTextAreaElement;
  // what is typed is there already; what a template or a saved copy puts in is not
  effect(() => { const { subject: s, body: b } = p.text.value; if (subject.value !== s) subject.value = s; if (body.value !== b) body.value = b; });

  /** Puts something in as if it were typed, so that undo takes it out again. */
  const type = (s: string, from: number, to: number) => {
    body.focus();
    body.setSelectionRange(from, to);
    if (!document.execCommand("insertText", false, s)) { body.setRangeText(s, from, to, "end"); p.change({ body: body.value }); }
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
      <div class="mlrow"><label for="mlsubject">Subject</label>{subject}</div>
      <div hidden={() => seeing.value}>
        <div class="mlmarks" role="toolbar" aria-label="Format">{MARKS.map(([icon, name, run]) => <button type="button" aria-label={name} title={name} onMouseDown={(e: Event) => e.preventDefault()} onClick={run}><Html html={ic(icon)} /></button>)}</div>
        {body}
      </div>
      {() => seeing.value && <MailView of={() => ({ l: p.text.value, to: p.to(), must: !!p.must?.() })} />}
    </div>
  );
}

/** The language of the few words the site adds under a mail. */
export const FootLang = ({ text, change }: Pick<ComposeProps, "text" | "change">) => (
  <span class="adseg" role="group" aria-label="Language">{(["en", "zh"] as const).map((l) => <button type="button" translate="no" aria-pressed={() => String(text.value.lang === l)} onClick={() => change({ lang: l })}>{l === "en" ? "English" : "中文"}</button>)}</span>
);
