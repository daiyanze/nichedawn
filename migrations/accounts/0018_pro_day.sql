-- One day of Pro (src/pro.ts), plan "day": it is bought first and begins when its owner starts it.
-- started: when that was. Empty for the other plans, which begin when they are paid.
ALTER TABLE pro_orders ADD COLUMN started INTEGER;
