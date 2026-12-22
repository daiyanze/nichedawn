-- What the administrator sets on /app/admin/limits (src/rules.ts): one row, "rules". value is JSON, at is when it was saved, in ms.
CREATE TABLE settings (key TEXT NOT NULL PRIMARY KEY, value TEXT NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID;
-- How often somebody without a login used each feature, by the day (UTC). visitor: a fingerprint of the IP address that is another one every day. Never what they looked up.
CREATE TABLE visitor_uses (day TEXT NOT NULL, visitor TEXT NOT NULL, feature TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, visitor, feature)) WITHOUT ROWID;
