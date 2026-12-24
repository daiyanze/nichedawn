-- How many days credits last once they are paid, as it was when they were ordered: a new number at /app/admin/pro is for orders after it.
-- What was ordered before there was a choice has 180, and so has its `ends`, which is written when an order is paid.
ALTER TABLE credit_orders ADD COLUMN days INTEGER NOT NULL DEFAULT 180;
