-- For the monitoring page: how much the site answered, hour by hour, and what went wrong. Counts only, nobody's address or account.
CREATE TABLE traffic (hour INTEGER NOT NULL, what TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (hour, what)) WITHOUT ROWID;
CREATE TABLE errors (day TEXT NOT NULL, path TEXT NOT NULL, message TEXT NOT NULL, n INTEGER NOT NULL, last INTEGER NOT NULL, PRIMARY KEY (day, path, message)) WITHOUT ROWID;
