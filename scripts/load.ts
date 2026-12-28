/**
 * How much the databases take: asks a copy of the site (src/load, load.jsonc) for more and more at once, says where it gets slow, and checks that
 * every use and every credit was counted exactly once. docs/operations.md, "Load test".
 *
 *   bun run load build                                          the Worker into dist-load/ (after `bun run build`)
 *   LOAD_KEY=… bun run load run <address> [--seconds 15] [--only lists,mix]     asks it; the report goes to load-result.json too
 *   bun run load clean                                          deletes the Worker and its accounts database
 */
import { appendFile, rm } from "node:fs/promises";
import type { Counts, People, Took } from "../src/load";
import { sh } from "./d1";

export const WORKER = "nichedawn-load", ACCOUNTS = "nichedawn-accounts-load";
/** How many ask at once, each the next thing as soon as it has its answer. */
const STEPS = [1, 2, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128, 256];
const PEOPLE = 300, TIMEOUT = 30_000;
/**
 * What still counts as working: 95 of 100 answers within `ms`, or within `times` what they took one at a time where that is longer (the way from
 * the runner to the database is part of it, and is not load), and at most this share failed or counted wrong.
 */
export const FINE = { ms: 1000, times: 2, share: 0.001 };
/** D1 stops a database that took too much within 10 seconds: a scenario does not begin inside the last one's, and a step has to be longer than that to show it. */
const REST = 15, LEAST = 12;
/** Where a scenario stops going up. */
const STOP = { ms: 5000, share: 0.05 };
/** A person who uses the site asks for something counted about this often, and the busiest hour has this share of a day. Both are guesses, for scale. */
export const USE = { seconds: 10, hour: 0.1 };

type Counted = keyof Counts;
interface Ask { path: string; counts: Counted; who: keyof People }
const any = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)], page = (n: number) => Math.floor(Math.random() * n);
const WORDS = ["tab", "ai", "dark", "video", "note", "price", "pdf", "translate", "shop", "mail", "color", "word"];
type Kind = Exclude<Counted, "credits">;
const ONE: Record<Kind, (ids: string[]) => string> = {
  record: () => "/data/record.json",
  lists: () => `/api/board?kind=all&page=${page(1000)}`,
  terms: () => `/api/terms?page=${page(20)}`,
  extension: (ids) => `/api/item?id=${any(ids)}`,
  // one in four finds nothing, which reads every name
  search: () => `/api/items?q=${Math.random() < 0.25 ? `zq${page(1e6)}` : any(WORDS)}`,
};
/** One visit as we guess it, in shares of what is asked. */
const MIX: [Kind, number][] = [["lists", 0.35], ["extension", 0.3], ["terms", 0.2], ["search", 0.05], ["record", 0.1]];
const plain = (k: Kind) => (ids: string[]): Ask => ({ path: ONE[k](ids), counts: k, who: "trial" });
export const SCENARIOS: Record<string, { says: string; next: (ids: string[]) => Ask }> = {
  record: { says: "A page that only counts a use (accounts database)", next: plain("record") },
  credits: { says: "A use paid with credits (accounts database)", next: () => ({ path: ONE.record([]), counts: "credits", who: "credits" }) },
  lists: { says: "A page of the extension list", next: plain("lists") },
  rising: { says: "A page of what is rising", next: () => ({ path: `/api/board?kind=rising&page=${page(400)}`, counts: "lists", who: "trial" }) },
  terms: { says: "A page of the term list", next: plain("terms") },
  extension: { says: "An extension's page", next: plain("extension") },
  search: { says: "A search by name, one in four without a hit", next: plain("search") },
  mix: { says: "All of these together, as in a visit", next: (ids) => { let r = Math.random(); return plain((MIX.find(([, share]) => (r -= share) < 0) ?? MIX[0])[0])(ids); } },
};

export interface Step {
  clients: number; seconds: number; ok: number;
  /** answers that were not one, by status; 0: none came */
  failed: Record<string, number>;
  /** ms, from the runner: half of them, and 95 of 100, came within */
  p50: number; p95: number;
  /** uses the database counted less those that were answered: below 0 some were free, above 0 some were counted twice */
  drift: number;
  /** for one request: queries before the answer, ms they ran and ms they were waited for */
  accounts: Part; scan: Part;
  /** what went wrong, in how many requests */
  errors: Record<string, number>;
}
interface Part { n: number; ran: number; waited: number; failed: number }
export interface Result { name: string; says: string; steps: Step[] }

export const share = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1))] ?? 0;
export const rate = (s: Step) => s.ok / s.seconds;
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
const bad = (s: Step) => { const failed = sum(s.failed); return failed / Math.max(1, failed + s.ok); };
export const fine = (s: Step, alone: Step = s) => s.ok > 0 && s.p95 <= Math.max(FINE.ms, FINE.times * alone.p95) && bad(s) <= FINE.share && Math.abs(s.drift) <= FINE.share * s.ok;
export const enough = (s: Step) => s.p95 > STOP.ms || bad(s) > STOP.share || !s.ok;
/** The steps before the first at which something was wrong: one that went well after that was luck. */
const upTo = (r: Result) => { const i = r.steps.findIndex((s) => !fine(s, r.steps[0])); return i < 0 ? r.steps : r.steps.slice(0, i); };
/** The most a second at which everything still was fine, and the most a second at all. */
export const capacity = (r: Result) => ({ fine: Math.max(0, ...upTo(r).map(rate)), most: Math.max(0, ...r.steps.map(rate)) });

export function report(all: Result[], items: number, when: string): string {
  const n = (x: number) => (x >= 10 ? Math.round(x).toLocaleString("en") : x.toFixed(1));
  const out = [`# Load test, ${when}`, "", `The scan's database had ${items.toLocaleString("en")} extensions. Fine: 95 of 100 answers within ${FINE.ms} ms (or ${FINE.times} times what they take one at a time, where that is longer), and at most ${FINE.share * 100}% failed or counted wrong.`, "",
    `| What | Fine up to, a second | Most a second | People at once | A day |`, "| --- | ---: | ---: | ---: | ---: |",
    ...all.map((r) => { const c = capacity(r); return `| ${r.says} | ${n(c.fine)} | ${n(c.most)} | ${n(c.fine * USE.seconds)} | ${n((c.fine * 3600) / USE.hour)} |`; }), "",
    `People at once: when each asks for something every ${USE.seconds} seconds. A day: requests, when the busiest hour has ${USE.hour * 100}% of them. Both are guesses, for scale.`];
  for (const r of all) out.push("", `## ${r.says}`, "", "| At once | A second | Half within, ms | 95% within, ms | Failed | Counted wrong | Accounts: queries, ran, waited (ms) | Scan: queries, ran, waited (ms) |", "| ---: | ---: | ---: | ---: | --- | ---: | --- | --- |",
    ...r.steps.map((s) => `| ${s.clients} | ${n(rate(s))} | ${n(s.p50)} | ${n(s.p95)} | ${Object.entries(s.failed).map(([k, v]) => `${v} (${k === "0" ? "no answer" : k})`).join(", ") || "0"} | ${s.drift > 0 ? "+" : ""}${s.drift} | ${[s.accounts, s.scan].map((p) => `${p.n.toFixed(1)}, ${p.ran.toFixed(1)}, ${p.waited.toFixed(1)}${p.failed ? `, ${p.failed.toFixed(3)} failed` : ""}`).join(" | ")} |`));
  const wrong = all.flatMap((r) => r.steps.flatMap((s) => Object.entries(s.errors).map(([e, k]) => `- ${r.name}, ${s.clients} at once: ${k} × ${e}`)));
  if (wrong.length) out.push("", "## What went wrong", "", ...wrong);
  return out.join("\n") + "\n";
}

/** The address a run may ask: the load test's own Worker, or one on this computer. */
export const allowed = (address: string) => { const { hostname: h } = new URL(address); return h === "localhost" || h === "127.0.0.1" || (h.startsWith(`${WORKER}.`) && h.endsWith(".workers.dev")); };

export async function run(address: string, key: string, o: { seconds?: number; only?: string[]; steps?: number[]; people?: number; pause?: number; say?: (s: string) => void; fetch?: (r: Request) => Promise<Response> } = {}) {
  if (!allowed(address)) throw new Error(`${address} is not the load test's own Worker.`);
  const { seconds = 15, only = Object.keys(SCENARIOS), steps = STEPS, say = console.log, people: n = PEOPLE, pause = 1000, fetch: get = fetch } = o;
  const unknown = only.filter((x) => !Object.hasOwn(SCENARIOS, x));
  if (unknown.length || !only.length) throw new Error(`No such scenario: ${unknown.join(", ")}. There are ${Object.keys(SCENARIOS).join(", ")}.`);
  const ask = (path: string, init: RequestInit = {}) => get(new Request(new URL(path, address), { ...init, headers: { "X-Load-Key": key, ...(init.headers as Record<string, string>) }, signal: AbortSignal.timeout(TIMEOUT) }));
  const own = async <T>(path: string, init?: RequestInit) => { const r = await ask(path, init); if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`); return (await r.json()) as T; };
  const as = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } });

  // a new address is not everywhere at once, and some machines go on saying it is not there: many answers at a time, five times in a row
  for (let good = 0, tries = 0; good < 5; await Bun.sleep(2 * pause)) {
    const got = await Promise.all(Array.from({ length: 30 }, () => ask("/load/counts").then(async (r) => (await r.text(), r.status), () => 0)));
    good = got.every((x) => x === 200) ? good + 1 : 0;
    if (++tries > 90) throw new Error(`The load test's Worker does not answer everywhere: ${got.join(" ")}`);
  }
  const people = await own<People>(`/load/seed?n=${n}`, { method: "POST" }), items = (await own<{ n: number }>("/load/items")).n;
  const ids: string[] = [];
  for (let p = 0; p < 8; p++) ids.push(...(await own<{ rows: { id: string }[] }>(`/api/board?kind=all&page=${p * 40}`, as(people.trial[0]))).rows.map((r) => r.id));
  if (!ids.length) throw new Error("The scan's database has no extensions.");
  // the one use a day that is free goes first, so that each one after it takes credits
  if (only.includes("credits")) for (let i = 0; i < people.credits.length; i += 20) await Promise.all(people.credits.slice(i, i + 20).map(async (t) => { const r = await ask(ONE.record([]), as(t)); if (!r.ok) throw new Error(`credits: ${r.status} ${await r.text()}`); await r.arrayBuffer(); }));

  /** Some counts are written after the answer: read until nothing more comes. */
  const settled = async () => {
    let last = "", now: Counts;
    do { last = JSON.stringify(now! ?? null); await Bun.sleep(pause); now = await own<Counts>("/load/counts"); } while (JSON.stringify(now) !== last);
    return now;
  };
  const all: Result[] = [];
  for (const name of only) {
    const { says, next } = SCENARIOS[name], r: Result = { name, says, steps: [] };
    if (all.length) await Bun.sleep(REST * pause);
    all.push(r);
    for (const clients of steps) {
      const before = await settled(), times: number[] = [], failed: Record<string, number> = {}, errors: Record<string, number> = {}, used = new Set<Counted>();
      const spent = { accounts: { n: 0, ran: 0, waited: 0, failed: 0 }, scan: { n: 0, ran: 0, waited: 0, failed: 0 } };
      const from = performance.now(), end = from + seconds * 1000;
      await Promise.all(Array.from({ length: clients }, async () => {
        while (performance.now() < end) {
          const a = next(ids), t = performance.now();
          used.add(a.counts);
          let status = 0;
          try {
            const res = await ask(a.path, as(any(people[a.who])));
            await res.arrayBuffer();
            status = res.status;
            const took = JSON.parse(res.headers.get("X-Load") ?? "null") as Took | null;
            for (const e of took?.errors ?? []) errors[e] = (errors[e] ?? 0) + 1;
            if (took) for (const db of ["accounts", "scan"] as const) for (const k of ["n", "ran", "waited", "failed"] as const) spent[db][k] += took[db][k];
          } catch (e) { status = 0; const said = `runner: ${(e as Error).message}`; errors[said] = (errors[said] ?? 0) + 1; }
          if (status === 200) times.push(performance.now() - t);
          else failed[status] = (failed[status] ?? 0) + 1;
        }
      }));
      const took = (performance.now() - from) / 1000, after = await settled(), ok = times.length, asked = ok + sum(failed);
      times.sort((a, b) => a - b);
      const per = (p: Part): Part => ({ n: p.n / asked, ran: p.ran / asked, waited: p.waited / asked, failed: p.failed / asked });
      const s: Step = { clients, seconds: took, ok, failed, p50: share(times, 0.5), p95: share(times, 0.95), drift: [...used].reduce((d, k) => d + after[k] - before[k], 0) - ok, accounts: per(spent.accounts), scan: per(spent.scan), errors };
      r.steps.push(s);
      say(`${name}, ${clients} at once: ${rate(s).toFixed(1)} a second, 95% within ${Math.round(s.p95)} ms, failed ${JSON.stringify(failed)}, counted wrong ${s.drift}${Object.keys(errors).length ? `, errors ${JSON.stringify(errors)}` : ""}`);
      if (enough(s)) break;
    }
  }
  return { items, results: all };
}

if (import.meta.main) {
  const [what, address] = process.argv.slice(2), flag = (f: string) => { const i = process.argv.indexOf(f); return i < 0 ? "" : process.argv[i + 1] ?? ""; };
  if (what === "build") {
    await rm("dist-load", { recursive: true, force: true });
    const r = await Bun.build({ entrypoints: ["src/load/index.ts"], outdir: "dist-load", target: "browser", external: ["node:*"], conditions: ["workerd", "worker"], format: "esm", minify: true });
    if (!r.success) { for (const l of r.logs) console.error(l); process.exit(1); }
  } else if (what === "run" && address) {
    const seconds = Number(flag("--seconds") || 15), only = flag("--only").split(/[\s,]+/).filter(Boolean);
    if (!(seconds >= LEAST && seconds <= 60)) throw new Error(`--seconds is from ${LEAST} to 60.`);
    const when = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC", { items, results } = await run(address, process.env.LOAD_KEY ?? "", { seconds, ...(only.length && { only }) });
    const text = report(results, items, when);
    await Bun.write("load-result.json", JSON.stringify({ when, items, results }, null, 1));
    if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, text);
    console.log(text);
  } else if (what === "clean") {
    // each on its own: one that was never made must not keep the other
    for (const cmd of [["delete", "--name", WORKER, "--force"], ["d1", "delete", ACCOUNTS, "--skip-confirmation"]]) await sh(["bunx", "wrangler", ...cmd]).then(console.log).catch((e) => { console.error(String(e)); process.exitCode = 1; });
  } else throw new Error("bun run load build | run <address> | clean");
}
