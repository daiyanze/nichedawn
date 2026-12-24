-- Tracked links (src/links.ts): /go/<code> leads to an extension's page in the store and counts the click for whoever made the link.
-- user_id: null once that account is deleted, so that a link already posted still leads to the store; its counts are gone and none are added.
CREATE TABLE links (code TEXT NOT NULL PRIMARY KEY, user_id TEXT, item TEXT NOT NULL, place TEXT NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID;
CREATE UNIQUE INDEX links_own ON links (user_id, item, place);
-- Counts only, by UTC day and country ("" when it is not known): nothing of who clicked.
CREATE TABLE link_clicks (code TEXT NOT NULL, day TEXT NOT NULL, country TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (code, day, country)) WITHOUT ROWID;
