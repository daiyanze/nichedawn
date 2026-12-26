-- The free trial of a new account (src/trial.ts): from when until when it has the daily limits of Pro. An administrator can move the end.
ALTER TABLE user ADD COLUMN trial_from INTEGER;
ALTER TABLE user ADD COLUMN trial INTEGER;
-- When a deleted account had its trial, under a fingerprint of the mailbox, so that deleting it and starting again gives no second one.
CREATE TABLE trial_left (mailbox TEXT PRIMARY KEY, trial_from INTEGER NOT NULL, trial INTEGER NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID;
