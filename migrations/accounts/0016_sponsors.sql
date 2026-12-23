-- Sponsorships (src/sponsors.ts): what somebody asks to show at /app/sponsor/apply, and what becomes of it.
-- places: "table,rail". start and ends: days (UTC), both shown. price: whole US dollars, as it was when they asked.
-- logo: a picture in sponsor_logos. next: a change of the words that waits for a yes, as JSON. due: until when it can be paid, in ms.
-- said: what we last wrote to them. refund: "asked" or "done". told: the last mail the daily run sent ("live" or "ending").
CREATE TABLE sponsorships (
  id TEXT PRIMARY KEY, at INTEGER NOT NULL, user_id TEXT, email TEXT NOT NULL, lang TEXT NOT NULL,
  places TEXT NOT NULL, start TEXT NOT NULL, ends TEXT NOT NULL, price INTEGER NOT NULL,
  name TEXT NOT NULL, line TEXT NOT NULL, line_zh TEXT NOT NULL DEFAULT '', url TEXT NOT NULL, logo TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
  next TEXT, state TEXT NOT NULL DEFAULT 'open', since INTEGER NOT NULL, due INTEGER, pay TEXT, receipt TEXT, said TEXT, refund TEXT, told TEXT);
CREATE INDEX sponsorships_state ON sponsorships (state, ends);
CREATE INDEX sponsorships_user ON sponsorships (user_id, at);
-- id: the SHA-256 of the picture. body: base64
CREATE TABLE sponsor_logos (id TEXT PRIMARY KEY, type TEXT NOT NULL, body TEXT NOT NULL, at INTEGER NOT NULL);
-- What happened to each, for the sponsor to read
CREATE TABLE sponsor_log (sponsor TEXT NOT NULL, at INTEGER NOT NULL, what TEXT NOT NULL);
CREATE INDEX sponsor_log_of ON sponsor_log (sponsor, at);
-- How often each was seen and opened, by the day (UTC). Never by whom
CREATE TABLE sponsor_counts (sponsor TEXT NOT NULL, day TEXT NOT NULL, place TEXT NOT NULL, views INTEGER NOT NULL DEFAULT 0, clicks INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (sponsor, day, place)) WITHOUT ROWID;
-- Who wants to hear when the weekly mail takes a sponsor
CREATE TABLE sponsor_wishes (user_id TEXT PRIMARY KEY, at INTEGER NOT NULL) WITHOUT ROWID;
