-- Every page of a list is one use, in every list alike, as the owner asked on 2026-12-24. A free account gets ten pages of 50 rows a day in each list and
-- Pro 300. Only for a site that has saved settings; a new one starts with LIMITS.first (src/config.ts), which says the same. What is closed or
-- without a limit stays so, and nobody with Pro gets less than before.
INSERT INTO admin_log (at, admin, what, target)
SELECT unixepoch() * 1000, 'deploy', 'limits', CASE WHEN json_extract(value, '$.on') THEN 'on' ELSE 'off' END FROM settings WHERE key = 'rules';
UPDATE settings SET at = unixepoch() * 1000, value = json_set(value, '$.features.lists.member', 10) WHERE key = 'rules' AND json_extract(value, '$.features.lists.member') BETWEEN 1 AND 15;
UPDATE settings SET at = unixepoch() * 1000, value = json_set(value, '$.features.lists.pro', 300) WHERE key = 'rules' AND json_extract(value, '$.features.lists.pro') > 0 AND json_extract(value, '$.features.lists.pro') < 300;
UPDATE settings SET at = unixepoch() * 1000, value = json_set(value, '$.features.terms.member', 10) WHERE key = 'rules' AND json_extract(value, '$.features.terms.member') BETWEEN 1 AND 9;
UPDATE settings SET at = unixepoch() * 1000, value = json_set(value, '$.features.terms.pro', 300) WHERE key = 'rules' AND json_extract(value, '$.features.terms.pro') > 0 AND json_extract(value, '$.features.terms.pro') < 300;
UPDATE settings SET at = unixepoch() * 1000, value = json_set(value, '$.features.publisher.member', 10) WHERE key = 'rules' AND json_extract(value, '$.features.publisher.member') BETWEEN 1 AND 9;
UPDATE settings SET at = unixepoch() * 1000, value = json_set(value, '$.features.publisher.pro', 300) WHERE key = 'rules' AND json_extract(value, '$.features.publisher.pro') > 0 AND json_extract(value, '$.features.publisher.pro') < 300;
UPDATE settings SET at = unixepoch() * 1000, value = json_set(value, '$.features.ports.member', 10) WHERE key = 'rules' AND json_extract(value, '$.features.ports.member') BETWEEN 1 AND 9;
UPDATE settings SET at = unixepoch() * 1000, value = json_set(value, '$.features.ports.pro', 300) WHERE key = 'rules' AND json_extract(value, '$.features.ports.pro') > 0 AND json_extract(value, '$.features.ports.pro') < 300;
UPDATE settings SET at = unixepoch() * 1000, value = json_set(value, '$.features.signals.member', 10) WHERE key = 'rules' AND json_extract(value, '$.features.signals.member') BETWEEN 1 AND 9;
UPDATE settings SET at = unixepoch() * 1000, value = json_set(value, '$.features.signals.pro', 300) WHERE key = 'rules' AND json_extract(value, '$.features.signals.pro') > 0 AND json_extract(value, '$.features.signals.pro') < 300;
