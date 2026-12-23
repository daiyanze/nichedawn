-- Subscriptions to Nichedawn Pro (src/prosub.ts), paid by card in US dollars and renewed by Stripe. No card details are here.
-- plan: "month" or "year". price: in cents, as it was when they subscribed. session, sub, customer: Stripe's ids.
-- until: up to when it is paid. renews: 0 once it was cancelled and only runs out. paid: when the first payment arrived.
-- state: open (not paid yet), active, late (a payment failed, Stripe tries again), ended, asked (wants the money back), refunded, lapsed (never paid).
CREATE TABLE pro_subs (
  id TEXT PRIMARY KEY, user_id TEXT, at INTEGER NOT NULL, plan TEXT NOT NULL, price INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'open', session TEXT, sub TEXT, customer TEXT, until INTEGER, renews INTEGER NOT NULL DEFAULT 1, paid INTEGER, asked INTEGER);
CREATE INDEX pro_subs_user ON pro_subs (user_id, state);
CREATE INDEX pro_subs_customer ON pro_subs (customer);
CREATE INDEX pro_subs_state ON pro_subs (state, until);
