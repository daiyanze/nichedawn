-- The weekly mail (src/weeklymail.ts): who asked for it. at: when they last turned it on. off_at: when they turned it off; the row is kept a while
-- after that, to show that they had asked. week: the Monday of the last week that was dealt with. sent: when the last mail went out.
CREATE TABLE weekly (
  user_id TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  off_at INTEGER,
  week TEXT NOT NULL,
  sent INTEGER,
  error TEXT
);
CREATE INDEX weekly_week ON weekly (week) WHERE off_at IS NULL;
