/** The shapes of the account answers, shared by the Worker (account.ts) and the pages. Types only. */

/** See auth.ts. */
export type LoginMode = "off" | "try" | "on";
export type Way = "google" | "github" | "email";

/** What the last scan found, in numbers: the login page shows them to a visitor. */
export interface ScanFacts { day: string; new: number; gone: number; checked: number; go: number; ids: number }
/** The answer of /api/me. */
export interface Me { login: LoginMode; ways: Way[]; user: { name: string; email: string; admin: boolean } | null; scan?: ScanFacts | null }

/** The answer of /api/account. */
export interface AccountPage {
  name: string;
  email: string;
  created: string;
  ways: Way[];
  linked: string[];
  tokens: { id: string; name: string; tail: string; created: number; used: number | null }[];
  feed: string;
  sessions: { id: string; agent: string; seen: string; here: boolean }[];
}
