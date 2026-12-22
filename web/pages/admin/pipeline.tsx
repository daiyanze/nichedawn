/** /admin/pipeline: how old each kind of data is, what each step of a scan took, and every run of the jobs. */
import { HEALTH } from "../../../src/health";
import type { AdminFresh, AdminPipeline, AdminRun, AdminScan, AdminStep, JobName } from "../../../src/me";
import { action, Html, signal, toast } from "../../../lean";
import { updown } from "../../components/bars";
import { ic } from "../../components/icons";
import { clock, took } from "../../lib/when";
import { load, send, show, title } from "../../lib/site";

const GITHUB = "https://github.com/daiyanze/nichedawn/actions";
const JOB: Record<JobName, string> = { scan: "Chrome scan", firefox: "Firefox comparison", deploy: "Site update", backup: "Backup" };
const FRESH: Record<AdminFresh["id"], [name: string, button: string | null]> = {
  list: ["Store list", null], details: ["Extension details", null], firefox: ["Firefox comparison", "Compare now"], site: ["Website", "Update now"], backup: ["Backup", "Back up now"],
};
const STEP: Record<AdminStep["id"], string> = {
  check: "Check the store's pages", list: "Read the store list", details: "Read new extensions", terms: "Find keywords and rivals", judge: "Judge, replay a year",
  reread: "Read old extensions again", repo: "Save to the data repository", d1: "Write to the database", health: "Check the result",
};
const HOW: Record<string, string> = { schedule: "Scheduled", workflow_dispatch: "By hand", push: "New code" };
const FIRST = 8;

const n = (v: number | undefined) => (v ?? 0).toLocaleString("en-US");
const pct = (v: number) => `${Math.round(v * 100)}%`;
const Dot = ({ bad, children }: { bad?: boolean; children?: string }) => <span class={`chipst ${bad ? "u-banned" : "u-odd"}`}><i></i>{children}</span>;

function freshNote(f: AdminFresh, now: number): string {
  if (f.failed !== null) return f.failed ? `The last run failed: ${f.failed}` : "The last run failed";
  switch (f.id) {
    case "list": return f.day ? `${n(f.facts.ids)} extensions, ${n(f.facts.new)} new, ${n(f.facts.gone)} gone` : "";
    case "details": return f.facts.reread === undefined ? "" : `${n(f.facts.reread)} read again`;
    case "firefox": return f.facts.open === undefined ? "" : `${n(f.facts.open)} gaps open`;
    case "site": return f.newer ? "A newer scan is waiting" : f.at ? `Updated ${clock(f.at, now)}` : "";
    case "backup": return f.facts.bytes ? `${(f.facts.bytes / 1e6).toFixed(0)} MB` : "Every Sunday 04:00";
  }
}

/** What a step dealt with, from what the scan said of itself. */
function handled(id: AdminStep["id"], { facts: f, ok }: AdminRun): string {
  if (f.ids === undefined) return "";
  switch (id) {
    case "list": return `${n(f.ids)} extensions, ${n(f.new)} new, ${n(f.gone)} gone`;
    case "details": return `${n(f.new)} extensions`;
    case "terms": return `${n(f.checked)} keywords`;
    case "judge": return f.go ? `${n(f.go)} to build now` : "None to build now";
    case "reread": return `${n(f.reread)} extensions`;
    case "health": return f.problems?.length ? `${f.problems.length} ${f.problems.length === 1 ? "problem" : "problems"}` : ok ? "No problems" : "";
    default: return "";
  }
}

function result(r: AdminRun): string {
  switch (r.job) {
    case "scan": return `${n(r.facts.new)} new`;
    case "firefox": return `${n(r.facts.read)} extensions read`;
    case "deploy": return r.facts.day ? `Data of ${r.facts.day.slice(5)}` : "Done";
    case "backup": return r.facts.bytes ? `${(r.facts.bytes / 1e6).toFixed(0)} MB` : "Done";
  }
}

const Scan = ({ of: { run, steps }, now }: { of: AdminScan; now: number }) => {
  const from = steps[0].start, to = Math.max(...steps.map((s) => s.end)), all = Math.max(1, to - from), at = (ms: number) => `${(((ms - from) / all) * 100).toFixed(2)}%`;
  return (
    <>
      <p class="meta">{`${HOW[run.how] ?? run.how}, ${took(run.ended - run.started)}, ${run.facts.errors ? `${n(run.facts.errors)} pages could not be read` : "every page was read"}`}</p>
      <div class="adlist"><table class="adsteps">
        <thead><tr><th>Step</th><th class="gt"><span>{clock(from, now)}</span><span>{clock(to, now)}</span></th><th class="n">Took</th><th class="n">Usually</th><th>Handled</th></tr></thead>
        <tbody>{steps.map((s) => (
          <tr><td>{STEP[s.id]}</td><td class="gt" aria-hidden="true"><i style={`left:${at(s.start)};width:${at(from + s.end - s.start)}`}></i></td>
            <td class="n">{s.slow ? <Dot>{took(s.end - s.start)}</Dot> : took(s.end - s.start)}</td><td class="n meta">{s.usual === null ? "" : took(s.usual)}</td><td>{handled(s.id, run)}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
};

export default async function pipelinePage() {
  title("Data pipeline");
  const p = await load<AdminPipeline>("/api/admin/pipeline"), now = p.now;
  const which = signal(0), every = signal(false), sure = signal<JobName | null>(null);
  const run = action((job: JobName) => send("/api/admin/run", { job }), { done: () => { sure.value = null; toast("Started. It shows here once it is done"); } });
  const Ask = ({ job, label, primary }: { job: JobName; label: string; primary?: boolean }) => <>{() => (sure.value === job
    ? <span class="acts"><button type="button" class="primary" disabled={() => run.busy.value} onClick={() => run.run(job)}>Yes, start it</button><button type="button" onClick={() => { sure.value = null; run.clear(); }}>Cancel</button></span>
    : <button type="button" class={primary ? "adgo" : ""} onClick={() => { run.clear(); sure.value = job; }}>{primary && <Html html={ic("refresh")} />}{label}</button>)}</>;
  const most = p.days.at(-1), rules: [string, string][] = [
    ["No new extensions", "The store list is read again every 10 minutes for an hour first"],
    [`${pct(HEALTH.maxShrink)} fewer extensions than the day before`, "The scan stops"],
    [`${pct(HEALTH.maxGrowth)} more extensions than the day before`, ""],
    [`${pct(HEALTH.maxErrorRate)} of the pages cannot be read`, ""],
    ["No results for today in the morning", ""],
  ];
  show(
    <div class="phead"><h1>Data pipeline</h1>{p.canRun ? <Ask job="scan" label="Scan again today" primary /> : <a class="btn" href={GITHUB}>Open on GitHub</a>}</div>,
    <>{() => run.error.value && <p class="ferr" role="alert">{run.error.value}</p>}</>,
    <section class="adsec"><h2>How fresh the data is</h2>
      <ul class="adrows">{p.fresh.map((f) => {
        const old = f.behind === null || f.behind > 0 || f.newer, [name, button] = FRESH[f.id];
        return <li><b>{name}</b><span>{f.day === null ? <Dot>None yet</Dot> : f.behind ? <Dot>{`${f.behind} ${f.behind === 1 ? "day" : "days"} old`}</Dot> : f.day.slice(5)}</span><span class="meta">{freshNote(f, now)}</span>{old && button && p.canRun ? <Ask job={f.job} label={button} /> : null}</li>;
      })}</ul>
    </section>,
    <section class="adsec">
      <div class="adtop"><h2>The scan, step by step</h2>{p.scans.length > 1 && <span class="adseg" role="group" aria-label="Scan">{p.scans.map((s, i) => <button type="button" aria-pressed={() => String(which.value === i)} onClick={() => { which.value = i; }}>{clock(s.run.started, now)}</button>)}</span>}</div>
      {p.scans.length ? <>{() => <Scan of={p.scans[which.value]} now={now} />}</> : <p class="meta">The next scan is the first one with its steps written down</p>}
    </section>,
    most && <section class="adsec"><h2>New and gone, day by day</h2>
      <p class="meta">New extensions above the line, gone ones below</p>
      <figure class="adchart"><Html html={updown(p.days.map((d) => ({ at: d.day.slice(5), up: d.new, down: d.gone })))} /></figure>
    </section>,
    <section class="adsec"><h2>Every run</h2>
      {p.runs.length ? <div class="adlist"><table class="adruns">
        <thead><tr><th>Job</th><th>Started</th><th>How</th><th class="n">Took</th><th>Result</th></tr></thead>
        {() => <tbody>{(every.value ? p.runs : p.runs.slice(0, FIRST)).map((r) => (
          <tr><td>{JOB[r.job]}</td><td>{clock(r.started, now)}</td><td>{HOW[r.how] ?? r.how}</td><td class="n">{took(r.ended - r.started)}</td><td>{r.ok ? result(r) : <Dot bad={!r.facts.problems?.length}>{r.said ?? "Failed"}</Dot>}</td></tr>
        ))}</tbody>}
      </table>{() => !every.value && p.runs.length > FIRST && <button type="button" onClick={() => { every.value = true; }}>Show 30 days</button>}</div> : <p class="meta">No run has been written down yet</p>}
    </section>,
    <section class="adsec"><h2>What raises an alarm</h2>
      <ul class="adrows two">{rules.map(([what, then]) => <li><span>{what}</span><span class="meta">{then}</span></li>)}</ul>
    </section>,
  );
}
