-- A single day of Pro can also be paid by card in US dollars (src/pro.ts). currency: what `price` is in, "cny" (fen) or "usd" (cents).
ALTER TABLE pro_orders ADD COLUMN currency TEXT NOT NULL DEFAULT 'cny';
