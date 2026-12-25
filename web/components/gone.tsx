/** What goes with a feature that is stopped, as a row under it on the admin pages (lib/touches.ts). */
import type { Feature } from "../../src/me";
import { touches } from "../lib/touches";

const List = ({ head, of, code }: { head: string; of: string[]; code?: boolean }) => (of.length
  ? <div><dt>{head}</dt>{of.map((x) => <dd translate={code ? "no" : undefined}>{x}</dd>)}</div> : null);

/** `off`: every feature that is stopped once this is saved. */
export const Gone = ({ f, off, cols }: { f: Feature; off: Feature[]; cols: number }) => {
  const t = touches(f, off);
  return (
    <tr class="adgone"><td colspan={String(cols)}><dl>
      <List head="Pages that close" of={t.pages} /><List head="Also" of={t.also} /><List head="Tools of AI apps" of={t.tools} code />
    </dl></td></tr>
  );
};
