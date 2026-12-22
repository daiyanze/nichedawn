/**
 * Deleting an account and making it again does not start the day's uses again: the counts of that day wait under a
 * fingerprint of the mailbox (mailbox.ts), and go to the next account the same mailbox makes before the day (UTC) is over.
 */
import type { AccountsDb } from "./auth";
import { mailboxOf } from "./mailbox";
import { sha256 } from "./tokens";

const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);
const print = (secret: string, day: string, email: string) => sha256(`${secret}:left:${day}:${mailboxOf(email)}`);

/** Before a person's counts are deleted. */
export async function leaveUses(db: AccountsDb, secret: string, user: { id: string; email: string }, now = Date.now()) {
  const day = dayOf(now);
  // two old accounts can share a mailbox: the higher count stays
  await db.prepare(`INSERT INTO uses_left (day, mailbox, feature, n) SELECT day, ?, feature, n FROM feature_uses WHERE user_id = ? AND day = ? AND n > 0
    ON CONFLICT (day, mailbox, feature) DO UPDATE SET n = max(n, excluded.n)`).bind(await print(secret, day, user.email), user.id, day).all();
}

/** For a new account. */
export async function takeUses(db: AccountsDb, secret: string, user: { id: string; email: string }, now = Date.now()) {
  const day = dayOf(now), mailbox = await print(secret, day, user.email);
  await db.batch([
    db.prepare("INSERT INTO feature_uses (user_id, day, feature, n) SELECT ?, day, feature, n FROM uses_left WHERE day = ? AND mailbox = ? ON CONFLICT (user_id, day, feature) DO UPDATE SET n = n + excluded.n").bind(user.id, day, mailbox),
    db.prepare("DELETE FROM uses_left WHERE day = ? AND mailbox = ?").bind(day, mailbox),
  ] as unknown as D1PreparedStatement[]);
}
