/** A button that copies a text and says so where it was pressed: its label becomes a tick and "Copied" for two seconds. Both labels take their place from the start, so nothing beside the button moves. */
import { Html, onCleanup, signal, toast } from "../../lean";
import { ic } from "./icons";

export function CopyButton({ text, label, said, primary = false }: { text: () => string; label: string; said: string; primary?: boolean }) {
  const done = signal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));
  const copy = async () => {
    try { await navigator.clipboard.writeText(text()); } catch { return toast("Copy blocked: select the text and copy it"); }
    // the toast is for a screen reader, and for who looks there
    toast(said);
    done.value = true;
    clearTimeout(timer);
    timer = setTimeout(() => { done.value = false; }, 2000);
  };
  return (
    <button type="button" class={() => ({ copybtn: true, primary, done: done.value })} onClick={copy}>
      <span class="copyask"><Html html={ic("copy")} />{label}</span>
      <span class="copydone" aria-hidden={() => !done.value}><Html html={ic("check")} />Copied</span>
    </button>
  );
}
