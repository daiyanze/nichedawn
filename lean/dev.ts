/**
 * Mistakes said in words. When code uses lean wrongly the message names the mistake and the fix, so whoever reads
 * it (a person or an agent) can mend the code from the message alone. Each starts with "lean:".
 *
 * oops: a mistake that cannot work, thrown. warn: a mistake that still draws something, but not what was meant:
 * written to the console as an error, once per message.
 */
export const oops = (msg: string) => new Error(`lean: ${msg}`);

const said = new Set<string>();
export function warn(msg: string) {
  if (said.has(msg)) return;
  said.add(msg);
  console.error(`lean: ${msg}`);
}

/** A short look at a value for a message: {"name":"x","users":3} cut to 60 characters. */
export function peekAt(v: unknown): string {
  let s: string;
  try { s = JSON.stringify(v) ?? String(v); } catch { s = String(v); }
  return s.length > 60 ? `${s.slice(0, 57)}...` : s;
}
