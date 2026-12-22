-- For the admin's page of one person: how often they used each feature (src/usage.ts), by the day. Never what they looked up.
CREATE TABLE feature_uses (user_id TEXT NOT NULL, day TEXT NOT NULL, feature TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (user_id, day, feature)) WITHOUT ROWID;
CREATE INDEX feature_uses_day ON feature_uses (day);
