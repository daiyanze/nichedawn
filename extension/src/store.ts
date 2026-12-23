/**
 * What to do with the version in the repository, given what the Chrome Web Store has (its API's fetchStatus answer).
 * Used by extension/publish.ts in the workflow, not by the extension.
 */
export interface Revision { state?: string; distributionChannels?: { crxVersion?: string }[] }
export interface StoreStatus { publishedItemRevisionStatus?: Revision; submittedItemRevisionStatus?: Revision; lastAsyncUploadState?: string; takenDown?: boolean; warned?: boolean }
export type Step = { do: "publish" } | { do: "nothing" | "wait" | "stop"; why: string };

const versionOf = (r?: Revision) => r?.distributionChannels?.[0]?.crxVersion ?? null;

/** Chrome's order of versions: one to four numbers, a missing one counts as 0. */
export function newer(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < 4; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

export function nextStep(version: string, s: StoreStatus): Step {
  if (s.takenDown) return { do: "stop", why: "The store has taken the extension down. See the developer dashboard" };
  const live = versionOf(s.publishedItemRevisionStatus), sent = versionOf(s.submittedItemRevisionStatus), state = s.submittedItemRevisionStatus?.state;
  if (live && !newer(version, live)) return { do: "nothing", why: `The store already has ${live}` };
  if (state === "PENDING_REVIEW") return { do: "wait", why: `${sent ?? "A version"} is still in review` };
  if (state === "STAGED") return { do: "wait", why: `${sent ?? "A version"} passed review and waits for Publish in the developer dashboard` };
  if (state === "REJECTED" && (!sent || !newer(version, sent))) return { do: "stop", why: `Google rejected ${sent ?? "the last version"}. Fix the reason in its e-mail, raise the version and merge` };
  // the first version is handed in by hand: its texts and privacy answers are in the dashboard only
  if (!live && !state) return { do: "wait", why: "Nothing has been submitted yet. Hand in the first version in the developer dashboard" };
  return { do: "publish" };
}
