-- The extensions a person put on their own list, "My extensions" (src/mine.ts). term: what they want it to be found by, "" when they did not say.
-- name: as the store had it that day, shown until the scan has read the extension. The scan asks for the ids alone, never for whose they are.
CREATE TABLE mine (user_id TEXT NOT NULL, item TEXT NOT NULL, term TEXT NOT NULL, name TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user_id, item)) WITHOUT ROWID;
CREATE INDEX mine_at ON mine (at);
