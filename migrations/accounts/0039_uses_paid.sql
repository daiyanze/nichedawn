-- How many of a day's uses credits paid for (src/rules.ts, Use): they are in n, which the most of a day goes by, but take nothing from the uses
-- the day gives. Otherwise somebody who spent credits and then got Pro would find those uses gone from Pro's, and pay again too early.
ALTER TABLE feature_uses ADD COLUMN paid INTEGER NOT NULL DEFAULT 0;
