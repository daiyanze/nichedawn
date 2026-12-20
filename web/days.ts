/** Days as the pickers read them, with no page needed (tested in test/datepick.test.ts). */

/** Every day from `from` to `to`, both included: the days of a free picker. */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(from + "T00:00:00Z"), end = Date.parse(to + "T00:00:00Z"); t <= end; t += 86400000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

/**
 * A typed day, made whole: "2026" or "2026-12" is the first day of that year or month for the start of a range,
 * the last for its end. "2026/12/5" and "2026.12.05" are read too. Anything else is null.
 */
export function typedDay(v: string, end: boolean): string | null {
  const m = v.trim().match(/^(\d{4})(?:[-/.](\d{1,2})(?:[-/.](\d{1,2}))?)?$/);
  if (!m) return null;
  const y = Number(m[1]), mo = m[2] ? Number(m[2]) : end ? 12 : 1;
  if (mo < 1 || mo > 12) return null;
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate(), d = m[3] ? Number(m[3]) : end ? last : 1;
  return d >= 1 && d <= last ? `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null;
}

