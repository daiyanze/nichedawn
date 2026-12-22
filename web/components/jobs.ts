/** The words for the scheduled jobs and the data they bring, as the admin pages use them. No DOM. */
import type { AdminFresh, AdminRun, JobName } from "../../src/me";
import { clock } from "../lib/when";

export const count = (v: number | undefined) => (v ?? 0).toLocaleString("en-US");
export const JOB: Record<JobName, string> = { scan: "Chrome scan", firefox: "Firefox comparison", deploy: "Site update", backup: "Backup" };
/** What each kind of data is called, and what its button says. */
export const FRESH: Record<AdminFresh["id"], [name: string, button: string | null]> = {
  list: ["Store list", null], details: ["Extension details", null], firefox: ["Firefox comparison", "Compare now"], site: ["Website", "Update now"], backup: ["Backup", "Back up now"],
};

/** One line on how a kind of data stands. */
export function freshNote(f: AdminFresh, now: number): string {
  if (f.failed !== null) return f.failed ? `The last run failed: ${f.failed}` : "The last run failed";
  switch (f.id) {
    case "list": return f.day ? `${count(f.facts.ids)} extensions, ${count(f.facts.new)} new, ${count(f.facts.gone)} gone` : "";
    case "details": return f.facts.reread === undefined ? "" : `${count(f.facts.reread)} read again`;
    case "firefox": return f.facts.open === undefined ? "" : `${count(f.facts.open)} gaps open`;
    case "site": return f.newer ? "A newer scan is waiting" : f.at ? `Updated ${clock(f.at, now)}` : "";
    case "backup": return f.facts.bytes ? `${(f.facts.bytes / 1e6).toFixed(0)} MB` : "Every Sunday 04:00";
  }
}

/** What a run that went well brought. */
export function result(r: AdminRun): string {
  switch (r.job) {
    case "scan": return `${count(r.facts.new)} new`;
    case "firefox": return `${count(r.facts.read)} extensions read`;
    case "deploy": return r.facts.day ? `Data of ${r.facts.day.slice(5)}` : "Done";
    case "backup": return r.facts.bytes ? `${(r.facts.bytes / 1e6).toFixed(0)} MB` : "Done";
  }
}
