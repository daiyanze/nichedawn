/**
 * What this visitor follows: terms and extensions. Without a login the list is in this browser only (localStorage "follow"). Once they
 * log in, what the browser had joins the list of their account (src/follows.ts) and the browser keeps a copy of that, brought up to
 * date each time the app opens; when the login ends, the copy goes. "followin" says that the list here is such a copy.
 */
import type { Followed } from "../../src/me";
import { FOLLOW_MAX } from "../../src/follow";
import { effect, kept, signal, toast } from "../../lean";
import { me } from "./me";
import { send } from "./site";

export type { Followed };
const KEY = "follow", COPY = "followin";

function read(): Followed {
  try {
    const v = JSON.parse(kept.get(KEY) ?? "{}") as Partial<Followed>;
    return { t: Array.isArray(v.t) ? v.t.filter((x) => typeof x === "string") : [], i: Array.isArray(v.i) ? v.i.filter((x) => typeof x === "string") : [] };
  } catch {
    return { t: [], i: [] };
  }
}

/** The list, for what redraws when it changes. */
export const following = signal<Followed>(read());
const save = (f: Followed) => {
  kept.set(KEY, f.t.length || f.i.length ? JSON.stringify(f) : null);
  following.value = f;
};
// changed in another tab
addEventListener("storage", (e) => { if (e.key === KEY || e.key === null) following.value = read(); });

/** Changes on their way to the account, one after the other. */
let last: Promise<unknown> = Promise.resolve();
let waiting = 0;
/** Tells the account, and takes over its list, which other devices may have changed, once nothing more is on its way. */
function tell(change: { add?: Partial<Followed>; drop?: Partial<Followed> }): Promise<void> {
  waiting++;
  const sent = last.then(() => send<Followed>("/api/account/follow", change)).finally(() => { waiting--; });
  last = sent.catch(() => {});
  return sent.then((f) => { if (!waiting && me.peek().user) save(f); });
}

/** Settles once the account has every change made so far. */
export const settled = () => last;

effect(() => {
  const { login, user } = me.value;
  if (user) {
    const mine = read();
    if (kept.get(COPY) || !(mine.t.length || mine.i.length)) {
      if (!waiting) save(user.follows);
      kept.set(COPY, "1");
      return;
    }
    // the first time here: what was followed before the login joins the account. When it fails, the next opening tries again
    void tell({ add: mine }).then(() => {
      kept.set(COPY, "1");
      const out = (["t", "i"] as const).reduce((n, k) => n + mine[k].filter((x) => !following.peek()[k].includes(x)).length, 0);
      if (out) toast(`Your account follows ${FOLLOW_MAX} already, ${out} from this browser left out`, 6000);
    }).catch(() => {});
  } else if (login !== "off" && kept.get(COPY)) {
    // it belongs to an account nobody is logged in to here any more
    save({ t: [], i: [] });
    kept.set(COPY, null);
  }
});

/** Follow or stop following; true when it is followed afterwards. False too when the list is full. */
export function toggleFollow(kind: keyof Followed, key: string): boolean {
  const f = read();
  const has = f[kind].includes(key);
  if (!has && f[kind].length >= FOLLOW_MAX) return false;
  save({ ...f, [kind]: has ? f[kind].filter((x) => x !== key) : [key, ...f[kind]] });
  // settled only once a change that failed is taken back, so that a page drawn after it shows the list as it is
  if (me.peek().user) last = tell({ [has ? "drop" : "add"]: { [kind]: [key] } }).catch(() => {
    if (!me.peek().user) return; // the login ended, and the copy went with it
    // as it was: the account does not have the change
    const now = read(), rest = now[kind].filter((x) => x !== key);
    save({ ...now, [kind]: has ? [key, ...rest] : rest });
    toast("Not saved to your account. Try again");
  });
  return !has;
}

/** The query that names the list: t=term,term&i=id,id */
export const followQuery = (f = following.peek()) =>
  [f.t.length ? `t=${f.t.map(encodeURIComponent).join(",")}` : "", f.i.length ? `i=${f.i.join(",")}` : ""].filter(Boolean).join("&");

/** The feed of the list, as a feed reader needs it: a whole address. `key`: the person's feed key, where the site asks for one. */
export const feedUrl = (f = following.peek(), key = "") => `${location.origin}/follow.xml?${followQuery(f)}${key ? `&k=${key}` : ""}`;
