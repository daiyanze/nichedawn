-- How often somebody was told the scheduled mail comes when they turned it on, in days: it never comes more often than that, whatever is set later.
ALTER TABLE weekly ADD COLUMN every INTEGER NOT NULL DEFAULT 7;
