import type { Status } from "./score";

/** One extension as read from a store page. `created` is in seconds since the epoch. */
export interface Item {
  id: string;
  name: string;
  rating: number | null;
  nr: number | null;
  desc?: string | null;
  site: string | null;
  cat: string | null;
  users: number | null;
  created: number | null;
  /** last update of the listing, seconds since the epoch (detail pages only) */
  updated?: number | null;
  /** the publisher as the store shows it (detail pages only): its id and display name, nothing else */
  pub?: { id: string; name: string | null } | null;
  /** the icon's address on Google's image server, as the store gives it (the picture itself is never copied) */
  icon?: string | null;
  /** what else the detail page says (detail pages only); kept apart from the catalog, see Details */
  more?: Details;
}

/**
 * The rest of a detail page that the scan keeps: the listing's version, size and languages, what the manifest
 * asks for, the store's own related extensions and the publisher's links. Read off the same page as the Item,
 * so it costs no request; it goes to D1 (details, changes) and not to the catalog, which it would make several times bigger.
 */
export interface Details {
  version: string | null;
  /** as the store writes it, e.g. "8.98MiB" */
  size: string | null;
  /** how many languages the listing is in */
  langs: number | null;
  /** manifest version: 2 or 3 */
  mv: number | null;
  /** API permissions, sorted */
  perms: string[];
  /** the sites it can read or run on: host permissions and content script matches, sorted */
  hosts: string[];
  /** what it may ask for later (optional permissions and hosts), sorted */
  optional: string[];
  /** the store's "related" extensions, in its order */
  related: string[];
  /** the lowest Chrome version it runs on */
  minChrome: string | null;
  support: string | null;
  privacy: string | null;
  /** the page says "Offers in-app purchases", which the developer declares: false is not "free". null: the page is not laid out as known */
  iap: boolean | null;
}

/** One extension counted for a term, as the checks keep it. */
export interface Row {
  id?: string;
  name: string;
  users: number;
  age: number | null;
  rel: boolean;
  reln: boolean;
  site: string | null;
  /** the publisher's id, when its page was read */
  pub?: string | null;
}

/** Statistics for one term over the extensions found for it. */
export interface Stat {
  q: string;
  n: number;
  n_rel: number;
  max_rel: number;
  big_rel: number;
  max_all: number;
  n_new: number;
  new_users: number;
  new_max: number;
  min_age: number | null;
  rows: Row[];
}

export type VerdictKind = "GO" | "WATCH" | "SKIP";

export interface Verdict {
  verdict: VerdictKind;
  score: number;
  term: string;
  reasons: string;
  wave_days: number;
  newest_days: number | null;
  entrants: number;
  leader: string;
  leader_pace: number;
  best_follower_pace: number;
  max_users_relevant: number;
  n_10k_plus: number;
  /** the public reading (see score.ts): worked out for every term, whatever the verdict */
  status: Status;
  /** 0–100 early score = s_early + s_growth + s_followers (before rounding) */
  early: number;
  s_early: number;
  s_growth: number;
  s_followers: number;
  /** tags joined with "|" */
  tags: string;
  /** publishers with a growing new extension (judge.ts growers) */
  growing: number;
  /** the version of the rules that made the call (JUDGE.rule) */
  rule: number;
}

/** A candidate term found by the detection step. */
export interface Candidate {
  term: string;
  n_new: number;
  n_old: number;
  users: number;
  top: number;
  first_days_ago: number;
  last_days_ago: number;
  examples: string[];
}

/** An extension whose detail page the scan has read, kept between days in catalog/items.json. */
export interface CatalogItem extends Item {
  /** first day the scan read it */
  seen: string;
  /** last day the scan read it */
  read: string;
}

/** Optional evidence from another source: term -> extensions to count for it (see src/extra.ts). */
export type Extra = Record<string, Item[]>;

/** Everything one day's verdicts are computed from (runs/<day>/evidence.json), so a day can be judged again. */
export interface Evidence {
  day: string;
  now: number;
  base: Omit<DayMeta, "checked" | "go" | "watch" | "skip" | "top" | "extra">;
  cats: [string, number][];
  terms: string[];
  /** term -> ids of the extensions whose name has the term */
  match: Record<string, string[]>;
  /** terms with more name matches than SCAN.matchCap (only the cap was read) */
  capped: Record<string, number>;
  items: Record<string, Item>;
  /** extensions that left the store since the previous snapshot and that the catalog knew (GAP.minUsers+ users) */
  gone?: Item[];
}

/** An opening next to a term: its biggest extension left the store, or has not been updated for a long time. */
export interface Gap {
  kind: "delisted" | "stale" | "low_rating";
  /** "" when a delisted extension matches no term checked today */
  term: string;
  id: string;
  name: string;
  users: number;
  /** stale: days since the last update */
  days: number | null;
  /** low_rating: the rating and how many ratings it is from */
  rating?: number;
  ratings?: number;
}

export interface DayMeta {
  new: number; gone: number; ids: number; fresh: number; checked: number; go: number; watch: number; skip: number;
  top: string; prev: string;
  /** detail pages of new extensions that could not be read (always 0 in days scanned before 2026-12-21) */
  sweepErrors: number;
  /** name lookups that could not be read */
  checkErrors: number;
  /** terms that got evidence from the optional extra source */
  extra?: number;
}
/** What the day page shows: everything it needs in one small file. */
export interface DayData {
  day: string;
  meta: DayMeta;
  cats: [string, number][];
  verdicts: Verdict[]; // GO and WATCH, plus the 30 best SKIPs for context
  entrants: Record<string, { name: string; users: number; age: number }[]>;
  gaps?: Gap[];
}

/** index/terms.json: term -> day -> [entrants, users of entrants, leader users, 10k+ on page 1, verdict letter, score, version of the rules (none: 1)]. */
export type TermIndex = Record<string, Record<string, [number, number, number, number, string, number, number?]>>;

