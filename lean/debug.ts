/**
 * Which signal redrew what. In the console of a page served by the dev server:
 *
 *   const stop = leanTrace()        every write says what it changed and what ran because of it
 *   leanTrace((u) => u.ran > 10)    only the writes that made more than ten parts run
 *
 *   lean: "a" to "ab", 2 parts ran     (open it: where it was written, where each part was made)
 *
 * It wraps the signals and effects from outside, so the shipped code carries nothing for it.
 */
import { peekAt } from "./dev";
import { fx, signal, Source } from "./reactive";

/** at and parts are call stacks: where the signal was written, where the parts that ran for it were made. */
export interface Update { from: unknown; to: unknown; at: string; ran: number; parts: string[] }

type Run = { go(): void; deps: Source[]; vers: number[] };
const stack = () => new Error().stack ?? "";
const probe = fx(() => {}), S = Object.getPrototypeOf(signal(0)) as object, F = Object.getPrototypeOf(probe) as Run;
probe.stop();
/** Where each part was made: noted from the moment this file is loaded, so a trace begun later can say it. */
const made = new WeakMap<Run, string>(), run = F.go;
F.go = function () {
  // nothing read yet: its first run, where it is made
  if (!this.deps.length) made.set(this, stack());
  run.call(this);
};

const files = new Map<string, Promise<string[]>>();
/** The first line of a stack that is not lean's own, as the file and the code there: read from the dev server's bundle, which names its modules. */
export async function place(stack: string): Promise<string> {
  for (const l of stack.split("\n")) {
    const m = /(https?:[^\s()]+):(\d+):\d+/.exec(l);
    if (!m) continue;
    if (!files.has(m[1])) files.set(m[1], fetch(m[1]).then((r) => r.text()).then((t) => t.split("\n"), () => []));
    const lines = await files.get(m[1])!;
    let i = Number(m[2]) - 1;
    const code = lines[i]?.trim();
    while (i >= 0 && !/^ {2}"[^"]+\.tsx?": /.test(lines[i] ?? "")) i--;
    const file = /"([^"]+)"/.exec(lines[i] ?? "")?.[1];
    if (file && !/(^|\/)lean\/(ui\/)?[\w-]+\.ts$/.test(file)) return `${file}  ${code!.slice(0, 100)}`;
  }
  return "lean itself";
}

async function print(u: Update) {
  const at = await place(u.at), parts = await Promise.all(u.parts.map(place)), n = new Map<string, number>();
  for (const p of parts) n.set(p, (n.get(p) ?? 0) + 1);
  console.groupCollapsed(`lean: ${peekAt(u.from)} to ${peekAt(u.to)}, ${u.ran} ${u.ran === 1 ? "part" : "parts"} ran`);
  console.log(`written in ${at}`);
  for (const [p, k] of n) console.log(`ran${k > 1 ? ` ${k} times` : ""}: ${p}`);
  console.groupEnd();
}

let off: (() => void) | null = null;
export function trace(show: (u: Update) => boolean = () => true, say: (u: Update) => void = print): () => void {
  off?.();
  const value = Object.getOwnPropertyDescriptor(S, "value")!, go = F.go, writes = new Map<Source, Update>();
  let told = true;
  const tell = () => { told = true; const all = [...writes.values()]; writes.clear(); for (const u of all) if (u.ran && show(u)) say(u); };
  /** The writes among what a part read, straight or through computeds. */
  const causes = (r: Run, out = new Set<Update>()) => {
    for (const s of r.deps) { const w = writes.get(s); if (w) out.add(w); else if ("deps" in s) causes(s as unknown as Run, out); }
    return out;
  };
  Object.defineProperty(S, "value", { ...value, set(this: Source & { peek(): unknown }, to: unknown) {
    const was = writes.get(this);
    if (!was) writes.set(this, { from: this.peek(), to, at: stack(), ran: 0, parts: [] }); else was.to = to;
    // told once the code that wrote is done: a batch and what it set off are over by then
    if (told) { told = false; queueMicrotask(tell); }
    value.set!.call(this, to);
  } });
  F.go = function () {
    if (this.deps.length) for (const u of causes(this)) { u.ran++; u.parts.push(made.get(this) ?? ""); }
    go.call(this);
  };
  return (off = () => { Object.defineProperty(S, "value", value); F.go = go; off = null; });
}
