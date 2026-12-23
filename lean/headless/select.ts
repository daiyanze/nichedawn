/**
 * A select with no looks: what it does (keys, focus, words for a screen reader), and nothing of what it looks like.
 * createSelect() gives sets of attributes and listeners; you write the elements and spread the sets on them:
 *
 *   const s = createSelect({ id: "sort", items, value: sort });      // sort = signal("new")
 *   <label {...s.label}>Sort by</label>
 *   <button {...s.trigger}>{() => s.selected.value?.label ?? "Choose"}</button>
 *   <div {...s.list}>{items.map((x) => <div {...s.option(x)}>{x.label}</div>)}</div>
 *   <input {...s.field("sort")} />                                    // only in a form
 *
 * Styles hang on what the elements say about themselves, never on a class of ours:
 *   trigger  data-state="open|closed"  data-empty (nothing chosen)  :disabled  :focus-visible
 *   list     data-side="top|bottom" (where it opened)  --trigger-width  [hidden] while closed
 *   option   data-state="checked|unchecked"  data-active (under the keys or the pointer)  data-disabled
 *
 * It follows the ARIA pattern "select-only combobox": the focus stays on the button, and aria-activedescendant
 * names the option the keys are on. The keys move without choosing; Enter, Space, Tab or Alt+ArrowUp choose,
 * Escape or a press outside leaves the choice as it was.
 */
import { onCleanup, onMount, type ReadSignal, computed, selector, type Signal, signal } from "../reactive";
import type { JSX } from "../jsx-runtime";
import { popover, type Popover } from "../ui/popover";

export interface SelectItem { value: string; label: string; disabled?: boolean }

export interface SelectOptions<T extends SelectItem> {
  /** The ids of the parts start with it: one of a kind on the page, and the same on the server and in the browser. */
  id: string;
  /** The options, or a function (a signal read in it) when they change. */
  items: readonly T[] | (() => readonly T[]);
  /** The value of the option chosen; "" for none. Read and written. */
  value: Signal<string>;
  disabled?: () => boolean;
}

type Tag<K extends keyof HTMLElementTagNameMap> = Omit<JSX.IntrinsicElements[K], "children">;

export interface Select<T extends SelectItem> {
  open: ReadSignal<boolean>;
  selected: ReadSignal<T | undefined>;
  label: Tag<"label">;
  trigger: Tag<"button">;
  list: Tag<"div">;
  option(item: T): Tag<"div">;
  /** A hidden field that sends the value with a form, and follows the form's reset. */
  field(name: string): Tag<"input">;
}

const PAGE = 10;

export function createSelect<T extends SelectItem>(o: SelectOptions<T>): Select<T> {
  const items = () => (typeof o.items === "function" ? o.items() : o.items);
  const open = signal(false), active = signal(""), side = signal<"top" | "bottom">("bottom");
  const selected = computed(() => items().find((x) => x.value === o.value.value));
  const isActive = selector(active), isChosen = selector(o.value);
  // a value may hold a space, which an id may not
  const idOf = (value: string) => `${o.id}-o-${encodeURIComponent(value)}`;
  let button: HTMLButtonElement, panel: HTMLElement, box: Popover | undefined;

  onMount(() => {
    box = popover({
      button, panel, fixed: true,
      onOpen() {
        panel.style.setProperty("--trigger-width", `${button.offsetWidth}px`);
        open.value = true;
        // the panel is as wide and as long as it will be only now
        box!.place();
        side.value = panel.getBoundingClientRect().top < button.getBoundingClientRect().top ? "top" : "bottom";
        const now = selected.peek();
        move(now && !now.disabled ? now : usable()[0]);
      },
      onClose() { open.value = false; active.value = ""; },
    });
    onCleanup(() => box!.close());
  });

  const usable = () => items().filter((x) => !x.disabled);
  function move(to: T | undefined) {
    if (!to) return;
    active.value = to.value;
    document.getElementById(idOf(to.value))?.scrollIntoView({ block: "nearest" });
  }
  function choose(value: string) {
    if (value && !items().find((x) => x.value === value)?.disabled) o.value.value = value;
    box!.close();
  }

  let typed = "", typedAt = 0;
  /** Letters go to the next option that starts with them; the same letter again goes on to the one after. */
  function type(key: string) {
    typed = Date.now() - typedAt > 700 ? key : typed + key;
    typedAt = Date.now();
    const all = usable(), at = all.findIndex((x) => x.value === active.peek());
    const word = [...typed].every((c) => c === typed[0]) ? typed[0] : typed;
    // one letter looks from the next option on, a longer word may still be the one it is on
    const from = word.length > 1 ? Math.max(at, 0) : at + 1;
    move([...all.slice(from), ...all.slice(0, from)].find((x) => x.label.toLowerCase().startsWith(word.toLowerCase())));
  }

  function onKeyDown(e: KeyboardEvent) {
    // an input method is at work, or the key is a shortcut of the page
    if (!box || e.isComposing || e.ctrlKey || e.metaKey) return;
    const k = e.key, was = open.peek(), typing = Date.now() - typedAt <= 700;
    const letter = k.length === 1 && (k !== " " || (was && typing)) && !e.altKey;
    if (!was) {
      if (!letter && !["ArrowDown", "ArrowUp", "Home", "End", "Enter", " "].includes(k)) return;
      e.preventDefault();
      box.open();
      // the arrows, Enter and Space open on the chosen one
      if (letter) {
        // nothing chosen yet: the first option counts too, it is not one to go on from
        if (!selected.peek()) active.value = "";
        type(k);
        if (!active.peek()) move(usable()[0]);
      } else if (k === "Home") move(usable()[0]);
      else if (k === "End") move(usable().at(-1));
      return;
    }
    if (k === "Tab") { choose(active.peek()); return; } // and the focus goes on, as it would
    const all = usable(), at = all.findIndex((x) => x.value === active.peek()), last = all.length - 1;
    if (letter) type(k);
    else if (k === "Enter" || k === " " || (k === "ArrowUp" && e.altKey)) choose(active.peek());
    else if (k === "Escape") { e.stopPropagation(); box.close(); }
    else if (k === "ArrowDown") move(all[Math.min(at + 1, last)]);
    else if (k === "ArrowUp") move(all[Math.max(at - 1, 0)]);
    else if (k === "PageDown") move(all[Math.min(at + PAGE, last)]);
    else if (k === "PageUp") move(all[Math.max(at - PAGE, 0)]);
    else if (k === "Home") move(all[0]);
    else if (k === "End") move(all[last]);
    else return;
    e.preventDefault();
  }

  return {
    open, selected,
    label: {
      id: `${o.id}-label`, for: o.id,
      // a label's click would press the button: like a system select, it only takes the focus
      onClick: (e) => { e.preventDefault(); button.focus(); },
    },
    trigger: {
      id: o.id, type: "button", role: "combobox",
      "aria-haspopup": "listbox", "aria-expanded": "false", "aria-controls": `${o.id}-list`, "aria-labelledby": `${o.id}-label`,
      "aria-activedescendant": () => (open.value && active.value ? idOf(active.value) : null),
      "data-state": () => (open.value ? "open" : "closed"),
      "data-empty": () => !selected.value,
      disabled: () => !!o.disabled?.(),
      ref: (el) => { button = el; },
      onKeyDown,
      // Firefox presses a button when Space comes up, whatever keydown said
      onKeyUp: (e) => { if (e.key === " ") e.preventDefault(); },
    },
    list: {
      id: `${o.id}-list`, role: "listbox", "aria-labelledby": `${o.id}-label`, hidden: true,
      "data-side": side,
      ref: (el) => { panel = el; },
      // a press in the list leaves the focus on the button
      onMouseDown: (e) => e.preventDefault(),
    },
    option: (x) => ({
      id: idOf(x.value), role: "option",
      "aria-selected": () => isChosen(x.value),
      "aria-disabled": x.disabled ? "true" : null,
      "data-state": () => (isChosen(x.value) ? "checked" : "unchecked"),
      "data-active": () => isActive(x.value),
      "data-disabled": !!x.disabled,
      onPointerMove: () => { if (!x.disabled) active.value = x.value; },
      onClick: () => { if (!x.disabled) choose(x.value); },
    }),
    field: (name) => ({
      type: "hidden", name, value: o.value,
      ref: (el) => onMount(() => {
        const first = o.value.peek(), back = () => { o.value.value = first; };
        el.form?.addEventListener("reset", back);
        onCleanup(() => el.form?.removeEventListener("reset", back));
      }),
    }),
  };
}
