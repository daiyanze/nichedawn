-- What a deleted account had used on its last day, so that deleting it and starting again gives no second helping (src/left.ts).
-- mailbox: a fingerprint that is another one every day. Gone when the day is over.
CREATE TABLE uses_left (day TEXT NOT NULL, mailbox TEXT NOT NULL, feature TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, mailbox, feature)) WITHOUT ROWID;
