-- Once a trial is over it takes Pro to go on (src/trial.ts). Whoever had an account before that gets the 7 days too, from the moment this
-- goes live, so that nobody loses their daily uses at once. An administrator has no limits, and somebody banned gets nothing.
UPDATE user SET trial_from = unixepoch() * 1000, trial = (unixepoch() + 7 * 86400) * 1000
WHERE trial IS NULL AND coalesce(role, '') <> 'admin' AND coalesce(banned, 0) = 0;
