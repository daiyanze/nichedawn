/** What another browser's store has under a term: the line on /term, read from /api/stores. */
import { storeUrl, STORE_LABEL, type TermStore } from "../../src/stores";
import { Chip, Help, plural } from "./ui";
import { fmt, q, request } from "../lib/site";

export const loadStores = async (term: string): Promise<TermStore[]> => {
  try {
    const r = await request(`/api/stores?term=${q(term)}`);
    return r.ok ? (((await r.json()) as { stores?: TermStore[] }).stores ?? []) : [];
  } catch {
    return [];
  }
};

/** One store's answer in words: nobody yet, or how many and the biggest of them. */
export const StoreLine = ({ s }: { s: TermStore }) => (
  <p class="tsteps">
    <span class="lab" translate="no">{STORE_LABEL[s.store] ?? s.store}</span>
    {s.n === 0 ? <span>Nobody yet</span> : (
      <>
        <span>{`${fmt(s.n)} ${plural(s.n, "extension")}, the biggest is`}</span>
        {s.leader_slug ? <a href={storeUrl(s.store, s.leader_slug)} translate="no">{s.leader}</a> : <span translate="no">{s.leader}</span>}
        <span>{`with ${fmt(s.leader_users ?? 0)} ${plural(s.leader_users ?? 0, "user")}`}</span>
      </>
    )}
    {s.open ? <Chip cls="s-new" label="Open here" /> : null}
    <span class="meta">{`read ${s.day}`}</span>
  </p>
);

/** The block for /term; nothing when no other store has looked at the term. */
export const OtherStores = ({ stores }: { stores: TermStore[] }) => (stores.length ? (
  <>
    <h2>Other stores<Help>Extensions in another browser's store with this term in their name or summary. Open here: the biggest Chrome extension of the term has 1,000 users or more and that store has nothing with 100. User counts are each store's own measure and do not compare one to one.</Help></h2>
    <div class="card">{stores.map((s) => <StoreLine s={s} />)}</div>
  </>
) : null);
