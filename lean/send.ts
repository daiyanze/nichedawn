/**
 * Sending and saving: the one way a page changes something on the server.
 *
 *   const send = createSender({ loader });                      // once, in the app's site file
 *   const save = action((name: string) => send("/api/name", { name }, { clears: ["/api/account"] }), { done: () => toast("Saved") });
 *
 *   <button disabled={() => save.busy.value} onClick={() => save.run("Dana")}>Save</button>
 *   {() => save.error.value && <p role="alert">{save.error.value}</p>}
 *   <form ref={(f) => handleSubmit(f, (v) => save.run(String(v.name)))}> ... </form>
 *
 * An action runs once at a time: a second press while it runs does nothing. A failure is kept in `error` in words a
 * person can read and never thrown, so a handler needs no try. Leaving the page does not stop a save that was sent.
 */
import type { Loader } from "./data";
import { signal, type ReadSignal } from "./reactive";

/** An answer that was not 2xx: `status` tells them apart, `body` is what came with it. The message is the answer's own { error } (or { message }), when it has one. */
export class HttpError extends Error {
  constructor(public status: number, message: string, public body: unknown = null) {
    super(message);
    this.name = "HttpError";
  }
}

/** The parsed JSON of an answer, or an HttpError. */
export async function answerOf<T>(r: Response, url: string): Promise<T> {
  if (r.ok) return (r.status === 204 ? null : await r.json()) as T;
  let body: unknown = null;
  try { body = await r.json(); } catch { /* not JSON: the status says enough */ }
  const b = body as { error?: unknown; message?: unknown } | null, said = b?.error ?? b?.message;
  throw new HttpError(r.status, typeof said === "string" && said ? said : `${url}: HTTP ${r.status}`, body);
}

export interface SendOptions {
  /** Default POST. */
  method?: string;
  /** Addresses whose kept answers this change makes old: the next load() reads them again. */
  clears?: string[];
}
export type Send = <T = unknown>(url: string, body?: unknown, o?: SendOptions) => Promise<T>;

/** Sends JSON and reads JSON. `loader` is the app's, for `clears`. */
export function createSender(o: { loader?: Pick<Loader, "clear">; fetch?: typeof fetch } = {}): Send {
  return async <T>(url: string, body: unknown = {}, { method = "POST", clears = [] }: SendOptions = {}) => {
    const r = await (o.fetch ?? fetch)(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const out = await answerOf<T>(r, url);
    for (const c of clears) o.loader?.clear(c);
    return out;
  };
}

export interface Action<A extends unknown[], T> {
  /** Runs it. Gives the result, or undefined when it failed or was already running. */
  run(...args: A): Promise<T | undefined>;
  /** True while it runs. */
  busy: ReadSignal<boolean>;
  /** Why the last run failed, in words; null when it did not. Cleared when the next run starts. */
  error: ReadSignal<string | null>;
  /** Forget the failure (the person typed again, closed the box). */
  clear(): void;
}
export interface ActionOptions<A extends unknown[], T> {
  /** After a run that worked. */
  done?: (result: T, ...args: A) => void;
  /** After one that failed; give words to show in place of the error's own message. */
  failed?: (error: unknown, ...args: A) => string | void;
}

export function action<A extends unknown[], T>(fn: (...args: A) => Promise<T> | T, o: ActionOptions<A, T> = {}): Action<A, T> {
  const busy = signal(false), error = signal<string | null>(null);
  return {
    busy, error,
    clear: () => { error.value = null; },
    async run(...args) {
      if (busy.peek()) return undefined;
      busy.value = true;
      error.value = null;
      try {
        const out = await fn(...args);
        o.done?.(out, ...args);
        return out;
      } catch (e) {
        // fetch() says only "Failed to fetch" when there is no connection
        const own = e instanceof TypeError ? "No connection. Try again." : e instanceof Error ? e.message : String(e);
        error.value = o.failed?.(e, ...args) || own;
        return undefined;
      } finally {
        busy.value = false;
      }
    },
  };
}
