-- Credits (src/credits.ts): bought once, spent when a day's uses of a feature are used up, and gone some months after they were paid.
-- credits: how many the order gives. price: in fen or cents, as it was when they ordered. ends: when what is left of them is gone.
-- state: as in pro_orders. user_id is empty once the account is gone.
CREATE TABLE credit_orders (
  id TEXT PRIMARY KEY, user_id TEXT, at INTEGER NOT NULL, credits INTEGER NOT NULL, price INTEGER NOT NULL, currency TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'open', session TEXT, payment TEXT, paid INTEGER, ends INTEGER, asked INTEGER);
CREATE INDEX credit_orders_user ON credit_orders (user_id, state);
CREATE INDEX credit_orders_payment ON credit_orders (payment);
CREATE INDEX credit_orders_state ON credit_orders (state, at);
-- What was taken from an order. What is left of it is not stored: it is its credits less these. One use can take from two orders,
-- and then has a row for each, with the same `use`. A use that got no answer is deleted again.
CREATE TABLE credit_spends (
  use TEXT NOT NULL, lot TEXT NOT NULL, user_id TEXT NOT NULL, at INTEGER NOT NULL, feature TEXT NOT NULL, credits INTEGER NOT NULL,
  PRIMARY KEY (use, lot));
CREATE INDEX credit_spends_lot ON credit_spends (lot, credits);
CREATE INDEX credit_spends_user ON credit_spends (user_id, at);
