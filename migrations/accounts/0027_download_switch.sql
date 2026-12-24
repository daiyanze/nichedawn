-- Each feature has a main switch now (src/switches.ts). Downloads were closed by setting their numbers to 0 (0025); they are stopped by
-- the switch instead, so that starting them again gives somebody something: one file a day with Pro. Only where nobody has opened them since.
UPDATE settings SET value = json_set(value, '$.off', json('["download"]'), '$.features.download.pro', 1)
WHERE key = 'rules' AND json_extract(value, '$.off') IS NULL
  AND json_extract(value, '$.features.download.visitor') = 0 AND json_extract(value, '$.features.download.member') = 0 AND json_extract(value, '$.features.download.pro') = 0;
