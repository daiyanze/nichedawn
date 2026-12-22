/** What the DOM tests use of bun:test, in a browser (../chrome.ts). Only that: an unknown matcher is an error. */
type Fn = () => unknown;
declare const tell: (msg: string) => void;
const tests: { file: string; name: string; fn: Fn }[] = [], after: Fn[] = [];
let current = "";
export const file = (f: string) => { current = f; };
export const test = (name: string, fn: Fn) => { tests.push({ file: current, name, fn }); };
export const afterAll = (fn: Fn) => { after.push(fn); };
export const GlobalRegistrator = { register() {}, async unregister() {} };

let calls = 0;
const waits = new Map<number, (err: string | null) => void>();
(globalThis as unknown as { answer: unknown }).answer = (id: number, err: string | null) => { waits.get(id)?.(err); waits.delete(id); };
/** Ask Chrome itself: Input.dispatchKeyEvent, Input.imeSetComposition ... */
export const chrome = (method: string, params: object = {}) => new Promise<void>((ok, no) => {
  waits.set(++calls, (err) => (err ? no(new Error(`${method}: ${err}`)) : ok()));
  tell(JSON.stringify({ call: calls, method, params }));
});

const show = (v: unknown) => { try { return JSON.stringify(v) ?? String(v); } catch { return String(v); } };
function equal(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b || a instanceof Node || b instanceof Node) return false;
  const x = Object.keys(a), y = Object.keys(b);
  return Array.isArray(a) === Array.isArray(b) && x.length === y.length && x.every((k) => equal((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}
export function expect(got: unknown) {
  const must = (ok: boolean, what: string) => { if (!ok) throw new Error(`expected ${show(got)} ${what}`); };
  return {
    toBe: (v: unknown) => must(Object.is(got, v), `to be ${show(v)}`),
    toEqual: (v: unknown) => must(equal(got, v), `to equal ${show(v)}`),
    toContain: (v: string) => must(String(got).includes(v), `to contain ${show(v)}`),
    toThrow: (v: string) => {
      let err: unknown;
      try { (got as Fn)(); } catch (e) { err = e; }
      must(err instanceof Error && err.message.includes(v), `to throw ${show(v)}, got ${err}`);
    },
  };
}

export async function start() {
  let bad = 0;
  for (const t of tests) {
    document.body.replaceChildren();
    try { await t.fn(); } catch (e) { bad++; tell(JSON.stringify({ say: `(fail) ${t.file}: ${t.name}\n  ${(e as Error).stack ?? e}` })); }
  }
  for (const f of after) await f();
  tell(JSON.stringify({ say: `${navigator.userAgent.match(/Chrome\/\d+/)?.[0]}: ${tests.length - bad} pass, ${bad} fail` }));
  tell(JSON.stringify({ end: bad }));
}
