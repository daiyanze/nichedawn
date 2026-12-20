/**
 * Answers kept in chrome.storage.local until the end of the local day they were fetched on, so a term
 * looked at twice in a day asks the site once. Anything past its day is dropped when the panel opens.
 */
export interface Entry<T> {
  value: T;
  /** milliseconds since the epoch: the next local midnight after it was saved */
  expires: number;
}

/** The next local midnight after `now`. */
export function endOfDay(now: number): number {
  const d = new Date(now);
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

export const isFresh = (e: Entry<unknown> | undefined | null, now: number): boolean =>
  !!e && typeof e.expires === "number" && e.expires > now;

/** The part of chrome.storage.local used here, so tests can pass a plain object. */
export interface Area {
  get(keys: string[] | null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string[]): Promise<void>;
}

const PREFIX = "c:";

export class DayCache {
  constructor(private area: Area, private clock: () => number = Date.now) {}

  async get<T>(key: string): Promise<T | undefined> {
    const k = PREFIX + key;
    const e = (await this.area.get([k]))[k] as Entry<T> | undefined;
    if (isFresh(e, this.clock())) return e!.value;
    if (e) await this.area.remove([k]);
    return undefined;
  }

  async set<T>(key: string, value: T): Promise<void> {
    const now = this.clock();
    await this.area.set({ [PREFIX + key]: { value, expires: endOfDay(now) } satisfies Entry<T> });
  }

  /** Drops every entry past its day. */
  async prune(): Promise<number> {
    const all = await this.area.get(null), now = this.clock();
    const old = Object.keys(all).filter((k) => k.startsWith(PREFIX) && !isFresh(all[k] as Entry<unknown>, now));
    if (old.length) await this.area.remove(old);
    return old.length;
  }
}

/** When the daily badge refresh runs next: the first `hour:minute` UTC after `now`. */
export function nextRefresh(now: number, at: { hour: number; minute: number }): number {
  const d = new Date(now);
  d.setUTCHours(at.hour, at.minute, 0, 0);
  if (d.getTime() <= now) d.setUTCDate(d.getUTCDate() + 1);
  return d.getTime();
}
