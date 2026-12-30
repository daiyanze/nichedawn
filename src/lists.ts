/**
 * The lists that the Worker reads whole and hands out a page at a time: publishers, one publisher's extensions, port gaps, warning
 * signs, the replay, the week, the alerts. Each says here how its columns are sorted and filtered; the pages only draw what
 * they get. A page holds LIST.rows rows, whatever the address asks for. The boards of extensions page in SQL (boards.ts), the lists of
 * terms in termlist.ts. No requests here, so it can be tested.
 */
import { localRows, viewFromUrl, type Col, type ColType, type Page } from "../web/lib/tableview";
import type { Alert } from "./alerts";
import { LIST } from "./config";
import type { Dev } from "./devs";
import type { ItemHit } from "./items";
import type { PortSet } from "./me";
import type { PortIn, PortIns } from "./portins";
import type { Replay, ReplayRow } from "./replay";
import { categoryWords, SIGNAL_KINDS, type Signal, type SignalKind, type Signals } from "./signals";
import { STORE_LABEL, type Ports, type TermStore } from "./stores";
import type { Weekly, WeekTerm } from "./weekly";
import { saidAlert } from "./why";

/** One page of a list: `matched` rows pass the filters, of `total`. */
export interface ListAnswer<R> extends Page<R> { total: number }
/** What a column is sorted and filtered on. */
type Cols<R> = Record<string, [ColType, (r: R) => string | number | null]>;

/** The page an address asks for: ?order=users&dir=asc&page=2&f.name=pdf (page from 0). Rows that are alike stay in the order they came in. */
export async function listPage<R>(rows: R[], cols: Cols<R>, p: URLSearchParams, order: string, dir: "asc" | "desc" = "desc"): Promise<ListAnswer<R>> {
  const all = Object.entries(cols).map(([key, [type, value]]): Col<R> => ({ key, label: key, type, value, cell: () => "" })), at = new Map(rows.map((r, i) => [r, i]));
  const view = { ...viewFromUrl(p, all as Col<unknown>[], order, dir), page: Number(p.get("page")) || 0 };
  return { ...(await localRows(rows, all, (a, b) => at.get(a)! - at.get(b)!)(view, LIST.rows)), total: rows.length };
}

// ---------------------------------------------------------------- publishers

/** A publisher in the list: its newest extensions only by the start of their names. */
export interface DevRow { id: string; name: string | null; recent: number; bulk: boolean; n: number; most: number; newest: string }
export interface DevsAnswer extends ListAnswer<DevRow> { bulk: number }
const DEV: Cols<DevRow> = {
  name: ["text", (d) => d.name || d.id], bulk: ["cat", (d) => (d.bulk ? "yes" : "no")], recent: ["num", (d) => d.recent], items: ["num", (d) => d.n], users: ["num", (d) => d.most], newest: ["text", (d) => d.newest],
};
export const devRow = (d: Dev): DevRow => ({ id: d.id, name: d.name, recent: d.recent, bulk: d.bulk, n: d.n, most: d.most, newest: d.items.map((i) => i.name.slice(0, 40)).join(", ") });
export const devsPage = async (devs: DevRow[], p: URLSearchParams): Promise<DevsAnswer> => ({ ...(await listPage(devs, DEV, p, "recent")), bulk: devs.filter((d) => d.bulk).length });

/** One publisher: what the list knows of it, and a page of its extensions. `n`: how many it has, which can be more than can be paged through. */
export interface DevAnswer extends ListAnswer<ItemHit> { name: string | null; bulk: boolean; recent: number; n: number }
export async function devPage(items: ItemHit[], d: DevRow | null, p: URLSearchParams, today: string, days: number): Promise<DevAnswer> {
  const from = new Date(Date.parse(today) - days * 864e5).toISOString().slice(0, 10);
  return {
    ...(await listPage<ItemHit>(items, { name: ["text", (x) => x.name], users: ["num", (x) => x.users], created: ["date", (x) => x.created] }, p, "created")),
    name: d?.name ?? null, bulk: d?.bulk ?? false, recent: d?.recent ?? items.filter((x) => x.created && x.created >= from).length, n: Math.max(d?.n ?? 0, items.length),
  };
}

// ---------------------------------------------------------------- port gaps and warning signs

/** `set`: the conditions the list was made with (portset.ts). */
export interface PortsAnswer extends ListAnswer<TermStore> { day: string | null; set: PortSet["firefox"] }
const PORT_COLS: Cols<TermStore> = {
  term: ["text", (r) => r.term], verdict: ["cat", (r) => r.verdict], chrome: ["num", (r) => r.chrome_users ?? 0], store: ["cat", (r) => STORE_LABEL[r.store] ?? r.store],
  n: ["num", (r) => r.n], leader: ["text", (r) => r.leader], users: ["num", (r) => r.leader_users ?? 0],
};
export const portsPage = async ({ day, rows }: Ports, p: URLSearchParams, set: PortSet["firefox"]): Promise<PortsAnswer> => ({ ...(await listPage(rows, PORT_COLS, p, "chrome")), day, set });

/** The words and extensions left out are the administrator's own business. */
type PortInsSet = Pick<PortSet["chrome"], "users" | "sameUsers" | "alikeUsers">;
export interface PortInsAnswer extends ListAnswer<PortIn> { day: string | null; set: PortInsSet }
const PORT_IN_COLS: Cols<PortIn> = {
  name: ["text", (r) => `${r.name} ${r.summary}`], users: ["num", (r) => r.users], rating: ["num", (r) => r.rating], updated: ["date", (r) => r.updated], way: ["cat", (r) => r.way], near: ["text", (r) => r.near],
};
export const portInsPage = async ({ day, rows }: PortIns, p: URLSearchParams, { users, sameUsers, alikeUsers }: PortInsSet): Promise<PortInsAnswer> => ({ ...(await listPage(rows, PORT_IN_COLS, p, "users")), day, set: { users, sameUsers, alikeUsers } });

/** `counts`: how many extensions show each sign. */
export interface SignalsAnswer extends ListAnswer<Signal> { day: string; kind: SignalKind; counts: Record<SignalKind, number> }
const num = (v: unknown) => Number(v ?? 0), text = (v: unknown) => String(v ?? "");
export async function signalsPage(all: Signals, p: URLSearchParams): Promise<SignalsAnswer> {
  const kind = SIGNAL_KINDS.find((k) => k === p.get("kind")) ?? SIGNAL_KINDS[0], words = kind === "owner" || kind === "perms";
  const cols: Cols<Signal> = {
    name: ["text", (s) => s.name], users: ["num", (s) => s.users], day: ["date", (s) => s.day], category: ["text", (s) => categoryWords(s.category)],
    before: kind === "perms" ? ["cat", (s) => text(s.before)] : words ? ["text", (s) => text(s.before)] : ["num", (s) => num(s.before)],
    after: words ? ["text", (s) => text(s.after)] : ["num", (s) => num(s.after)],
    // users lost, or how far a rating fell; for an old one its days without an update
    lost: ["num", (s) => num(s.before) - num(s.after)], fell: ["num", (s) => num(s.before) - num(s.after)],
    age: ["num", (s) => (s.day ? Math.round((Date.parse(all.day) - Date.parse(s.day)) / 864e5) : null)],
  };
  return { ...(await listPage(all[kind], cols, p, kind === "rating" ? "fell" : "users")), day: all.day, kind, counts: Object.fromEntries(SIGNAL_KINDS.map((k) => [k, all[k].length])) as SignalsAnswer["counts"] };
}

// ---------------------------------------------------------------- the replay, the week and the alerts

export type ReplayAnswer = Omit<Replay, "rows"> & ListAnswer<ReplayRow>;
export async function replayPage({ rows, ...rest }: Replay, p: URLSearchParams): Promise<ReplayAnswer> {
  return { ...rest, ...(await listPage<ReplayRow>(rows, {
    day: ["date", (o) => o.day], term: ["text", (o) => o.term], then: ["num", (o) => o.then], after: ["num", (o) => o.after], name: ["text", (o) => o.name], users: ["num", (o) => o.users],
    after_users: ["num", (o) => (o.after ? o.after_users : null)],
  }, p, "day")) };
}

const ALERT: Cols<Omit<Alert, "kind"> & { kind: string }> = { day: ["date", (a) => a.day], kind: ["cat", (a) => a.kind], term: ["text", (a) => a.term], score: ["num", (a) => a.score ?? null], text: ["text", (a) => a.text] };
/** The days the alerts are from. */
export interface AlertsAnswer extends ListAnswer<Alert> { from: string; to: string }
export async function alertsPage(alerts: Alert[], p: URLSearchParams): Promise<AlertsAnswer> {
  const days = alerts.map((a) => a.day).sort();
  return { ...(await listPage(alerts.map(saidAlert), ALERT, p, "day")), from: days[0] ?? "", to: days[days.length - 1] ?? "" };
}

export const TOPICS = ["terms", "heating", "openings"] as const;
export type Topic = (typeof TOPICS)[number];
export type Heat = Weekly["heating"][number];
export type WeekAnswer = Omit<Weekly, Topic> & ListAnswer<Alert | WeekTerm | Heat> & { topic: Topic; counts: Record<Topic, number> };
export async function weekPage({ terms, heating, openings, ...rest }: Weekly, p: URLSearchParams): Promise<WeekAnswer> {
  const topic = TOPICS.find((t) => t === p.get("topic")) ?? TOPICS[0], counts = { terms: terms.length, heating: heating.length, openings: openings.length };
  if (topic === "heating") return { ...rest, topic, counts, ...(await listPage<Heat>(heating, { term: ["text", (h) => h.term], from: ["num", (h) => h.from], to: ["num", (h) => h.to], gain: ["num", (h) => h.gain], days: ["num", (h) => h.days] }, p, "gain")) };
  return { ...rest, topic, counts, ...(await listPage<Alert | WeekTerm>(topic === "terms" ? terms.map(saidAlert) : openings, ALERT, p, "day")) };
}
