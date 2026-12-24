-- Which terms somebody was shown today, so that a term seen twice counts once (src/seen.ts). who: a fingerprint of the account or of the
-- connection that changes every day; term: a fingerprint of the two together. Rows of earlier days are deleted every day.
CREATE TABLE seen_terms (
  who  TEXT NOT NULL,
  day  TEXT NOT NULL,
  term INTEGER NOT NULL,
  PRIMARY KEY (who, day, term)
) WITHOUT ROWID;
