/**
 * An editor for JSON: a real <textarea> with see-through text over the same text in colour, so typing, undo, input methods and screen
 * readers are the browser's own. Line numbers beside it carry a dot where something is wrong. Tab indents, and after Escape leaves.
 */
import { bitsOf, lineOf, type Bit, type JsonText, type Mark, type Range } from "../../src/json";
import { bindValue, effect, type Signal } from "../../lean";

const Bits = ({ of }: { of: Bit[] }) => <>{of.map((b) => (b.kind || b.mark ? <span class={[b.kind && `js-${b.kind}`, b.mark && `mk ${b.mark}`]}>{b.s}</span> : b.s))}</>;

export interface JsonEditor {
  /** Replaces all of it, as one step that can be undone. */
  put(text: string): void;
  /** Selects a place and brings it into view. */
  go(to: Range): void;
}

export function JsonEdit({ id, label, text, read, marks, placeholder, caret, ref }: {
  id: string; label: string; text: Signal<string>; read: () => JsonText; marks: () => Mark[]; placeholder?: string; caret?: Signal<number>; ref: (e: JsonEditor) => void;
}) {
  let area!: HTMLTextAreaElement, box!: HTMLElement, leaving = false;
  // through the browser's own editing, so that Ctrl+Z takes it back
  const type = (s: string) => { if (!document.execCommand("insertText", false, s)) { area.setRangeText(s, area.selectionStart, area.selectionEnd, "end"); area.dispatchEvent(new Event("input", { bubbles: true })); } };
  const keys = (e: KeyboardEvent) => {
    if (e.isComposing) return;
    if (e.key === "Escape") { leaving = true; return; }
    const { value: v, selectionStart: from, selectionEnd: to } = area;
    if (e.key === "Tab" && !leaving && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const start = v.lastIndexOf("\n", from - 1) + 1, lines = v.slice(start, to);
      if (!e.shiftKey && !lines.slice(from - start).includes("\n")) return type("  ");
      const moved = e.shiftKey ? lines.replace(/^ {1,2}|^\t/gm, "") : lines.replace(/^(?=.)/gm, "  ");
      if (moved === lines) return;
      area.setSelectionRange(start, to);
      if (moved) type(moved); else document.execCommand("delete");
      return area.setSelectionRange(start, start + moved.length);
    }
    if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      e.preventDefault();
      const line = v.slice(v.lastIndexOf("\n", from - 1) + 1, from), indent = /^[ \t]*/.exec(line)![0], opens = /[{[]\s*$/.test(line), closes = opens && /^[ \t]*[}\]]/.test(v.slice(to));
      type(`\n${indent}${opens ? "  " : ""}${closes ? `\n${indent}` : ""}`);
      if (closes) area.setSelectionRange(area.selectionStart - indent.length - 1, area.selectionStart - indent.length - 1);
    }
    if (e.key !== "Shift") leaving = false;
  };
  const moved = () => { if (caret) caret.value = area.selectionStart; };
  ref({
    put(s) { area.focus({ preventScroll: true }); area.select(); type(s); area.setSelectionRange(0, 0); box.scrollTo(0, 0); moved(); },
    go(to) {
      area.focus({ preventScroll: true });
      area.setSelectionRange(to.from, to.to);
      const row = box.querySelectorAll<HTMLElement>(".jsnum>i")[lineOf(area.value, to.from) - 1];
      if (row) box.scrollTo(0, row.offsetTop - box.clientHeight / 3);
      moved();
    },
  });
  return (
    <div class="jsed" ref={(el: HTMLElement) => { box = el; }}>
      <div class="jsnum" aria-hidden="true">{() => {
        const t = text.value, dots = new Map([...marks()].reverse().map((m) => [lineOf(t, m.from), m.cls]));
        return Array.from({ length: t.split("\n").length }, (_, i) => <i class={dots.get(i + 1)}>{i + 1}</i>);
      }}</div>
      <div class="jstext">
        <pre aria-hidden="true">{() => bitsOf(text.value, read().tokens, marks()).map((r) => <><Bits of={r} />{"\n"}</>)}</pre>
        <textarea id={id} aria-label={label} aria-description="Tab indents. Press Escape, then Tab, to leave the editor" placeholder={placeholder} rows="1" spellcheck="false" autocomplete="off" onKeyDown={keys} onSelect={moved} onKeyUp={moved} onClick={moved} onBlur={() => { leaving = false; }}
          ref={(el: HTMLTextAreaElement) => { area = el; el.wrap = "off"; el.autocapitalize = "off"; bindValue(el, text); effect(() => { el.setAttribute("aria-invalid", String(!!text.value.trim() && !!read().fault)); }); }}></textarea>
      </div>
    </div>
  );
}

/** The lines of a file that marks are on, as they stand there. onOpen: to the place in the editor. */
export function JsonLines({ text, read, marks, onOpen }: { text: string; read: JsonText; marks: Mark[]; onOpen: (to: Range) => void }) {
  const rows = bitsOf(text, read.tokens, marks), at = new Map([...marks].reverse().map((m) => [lineOf(text, m.from), m]));
  return (
    <div class="jslines">
      {[...at].sort((a, b) => a[0] - b[0]).map(([n, m]) => (
        <button type="button" aria-label={`Edit line ${n}`} title="Edit this line" onClick={() => onOpen(m)}><i>{n}</i><code translate="no"><Bits of={rows[n - 1]!.map((b, i) => (i ? b : { ...b, s: b.s.trimStart() }))} /></code></button>
      ))}
    </div>
  );
}
