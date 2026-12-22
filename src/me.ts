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

// ---------------------------------------------------------------- the admin pages (admin.ts)

/** ways: the logins connected; none means codes by e-mail. */
export interface AdminUser { id: string; email: string; name: string; ways: string[]; created: string; last: number | null; tokens: number; today: number; state: UserState }
/** odd: far more requests today than people usually make. */
export type UserState = "ok" | "odd" | "banned" | "admin";
/** /api/admin/users: one page of the list, how many match, how many there are and how many stand out. */
export interface AdminUsers { users: AdminUser[]; found: number; all: number; odd: number }
/** /api/admin/user: one person. usual is what people read on a usual day. */
export interface AdminUserPage extends AdminUser {
  usual: number;
  tokenList: { name: string; tail: string; used: number | null }[];
  sessions: number;
  days: { day: string; web: number; token: number; limited: number }[];
  log: { at: number; what: string; admin: string | null }[];
}
