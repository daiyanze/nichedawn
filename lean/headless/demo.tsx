/** One component, two themes, light and dark: only the attributes on the section around it differ. */
import { render, signal } from "../index";
import { createSelect, type SelectItem } from "./select";

const SORTS: SelectItem[] = [
  { value: "new", label: "Newest" }, { value: "users", label: "Most users" }, { value: "growth", label: "Fastest growth" },
  { value: "rating", label: "Best rated" }, { value: "revenue", label: "Revenue", disabled: true }, { value: "name", label: "Name" },
];

/** What an app writes once, with its own markup: the select it uses everywhere. */
function Select(p: { id: string; label: string; items: SelectItem[]; value: ReturnType<typeof signal<string>>; placeholder?: string }) {
  const s = createSelect(p);
  return (
    <div class="sel">
      <label {...s.label}>{p.label}</label>
      <button {...s.trigger}><span>{() => s.selected.value?.label ?? p.placeholder ?? "Choose"}</span></button>
      <div {...s.list}>{p.items.map((x) => <div {...s.option(x)}>{x.label}</div>)}</div>
    </div>
  );
}

render(document.body, () => <>
  {["quiet", "ticket"].flatMap((ui) => ["light", "dark"].map((theme) => {
    const sort = signal("users"), none = signal("");
    return (
      <section data-ui={ui} data-theme={theme}>
        <b>{ui}, {theme}</b>
        <Select id={`${ui}-${theme}-a`} label="Sort by" items={SORTS} value={sort} />
        <Select id={`${ui}-${theme}-b`} label="Then by" items={SORTS} value={none} />
      </section>
    );
  }))}
</>);
