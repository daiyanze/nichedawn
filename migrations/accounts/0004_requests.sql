-- What publishers ask for with the form at /app/removal: an entry corrected or taken off the site (src/requests.ts).
-- key: a fingerprint of the key in the mail that confirms the address. visitor: a fingerprint, for the limits, emptied after two days.
CREATE TABLE requests (
  id TEXT PRIMARY KEY, at INTEGER NOT NULL, kind TEXT NOT NULL, item TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, lang TEXT NOT NULL,
  words TEXT NOT NULL, key TEXT NOT NULL, confirmed INTEGER, visitor TEXT,
  state TEXT NOT NULL DEFAULT 'open', done INTEGER, reply TEXT, replied INTEGER NOT NULL DEFAULT 0);
CREATE INDEX requests_state ON requests (state, at);
CREATE INDEX requests_at ON requests (at);
CREATE INDEX requests_key ON requests (key);
