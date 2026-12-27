/**
 * One mailbox, one account: many addresses can lead to the same mailbox (me+1@gmail.com, m.e@gmail.com), and each would
 * otherwise start with its own free trial. The key is only compared with other keys. Mail always goes to the address as it was typed.
 */

/** Gmail reads no dots in a name, and has two domains. For anyone else m.e and me can be two people. */
const GMAIL = new Set(["gmail.com", "googlemail.com"]);

/** The mailbox an address leads to. migrations/accounts/0009_mailbox.sql says the same in SQL. */
export function mailboxOf(email: string): string {
  const e = email.trim().toLowerCase(), at = e.lastIndexOf("@");
  let name = e.slice(0, at), domain = e.slice(at + 1);
  const plus = name.indexOf("+");
  if (plus > 0) name = name.slice(0, plus);
  if (GMAIL.has(domain)) [name, domain] = [name.replaceAll(".", ""), "gmail.com"];
  return `${name}@${domain}`;
}
