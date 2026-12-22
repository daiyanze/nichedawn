-- What each person follows: kind 't' a term, 'i' an extension's id. at: when, in ms. The scan asks for the terms alone, never for whose they are (scripts/followed.ts).
CREATE TABLE follows (user_id TEXT NOT NULL, kind TEXT NOT NULL, key TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user_id, kind, key)) WITHOUT ROWID;
CREATE INDEX follows_key ON follows (kind, key);
