-- Nichedawn Pro (src/pro.ts): every order for some days of it, paid once through Stripe. No card or wallet details are here.
-- plan: "month" or "year". days: how many it adds. price: in fen, as it was when they ordered. session, payment: Stripe's ids.
-- paid: when the money arrived. asked: when they asked for it back. user_id is empty once the account is gone.
-- state: open (not paid yet), paid, asked (wants the money back, no longer counts), refunded, lapsed (never paid).
CREATE TABLE pro_orders (
  id TEXT PRIMARY KEY, user_id TEXT, at INTEGER NOT NULL, plan TEXT NOT NULL, days INTEGER NOT NULL, price INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'open', session TEXT, payment TEXT, paid INTEGER, asked INTEGER);
CREATE INDEX pro_orders_user ON pro_orders (user_id, state);
CREATE INDEX pro_orders_payment ON pro_orders (payment);
CREATE INDEX pro_orders_state ON pro_orders (state, at);
