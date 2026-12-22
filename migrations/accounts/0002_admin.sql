-- For the admin pages: when a person last asked for something and how often the rate limit stopped them, and who changed what.
ALTER TABLE uses ADD COLUMN limited INTEGER NOT NULL DEFAULT 0;
ALTER TABLE uses ADD COLUMN last INTEGER;
CREATE TABLE admin_log (at INTEGER NOT NULL, admin TEXT NOT NULL, what TEXT NOT NULL, target TEXT NOT NULL);
CREATE INDEX admin_log_target ON admin_log (target, at);
