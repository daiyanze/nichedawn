-- Extensions people built from a term found here and sent in for the Wins page (src/wins.ts).
-- found: the first day the scan checked the term. said, said_day: its call on the last scan day up to the launch, when there was one. "by": the name to show. proof: how the author says we can tell that it is theirs; never shown.
CREATE TABLE wins (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE, at INTEGER NOT NULL,
  item TEXT NOT NULL, name TEXT NOT NULL, term TEXT NOT NULL, found TEXT NOT NULL, said TEXT, said_day TEXT,
  words TEXT NOT NULL, "by" TEXT NOT NULL, site TEXT NOT NULL, proof TEXT NOT NULL, lang TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'open', done INTEGER, reply TEXT, replied INTEGER NOT NULL DEFAULT 0);
CREATE INDEX wins_state ON wins (state, at);
CREATE INDEX wins_user ON wins (user_id, at);
-- one entry an extension on the page; several people may ask for the same one, and we find out whose it is
CREATE UNIQUE INDEX wins_shown ON wins (item) WHERE state = 'shown';
