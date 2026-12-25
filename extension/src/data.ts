/** What the side panel shows of an extension, kept until the end of the day it was asked on. */
import type { Beside } from "../../src/beside";
import * as api from "./api";
import type { DayCache } from "./cache";

/** One extension with its readings, or null when no scan has read it: that is not kept, as the next scan may. */
export async function item(cache: DayCache, id: string): Promise<Beside | null> {
  const had = await cache.get<Beside>(`x:${id}`);
  if (had) return had;
  const page = await api.item(id);
  if (page) await cache.set(`x:${id}`, page);
  return page;
}
