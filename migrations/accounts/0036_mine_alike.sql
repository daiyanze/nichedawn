-- New extensions that look like one on somebody's list (src/alike.ts). ok: 1 when they said that it is no copy of theirs. told: when a mail told them of it.
CREATE TABLE mine_alike (user_id TEXT NOT NULL, item TEXT NOT NULL, other TEXT NOT NULL, ok INTEGER NOT NULL DEFAULT 0, told INTEGER, PRIMARY KEY (user_id, item, other)) WITHOUT ROWID;
