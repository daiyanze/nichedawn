-- Fewer pages a day for a free account, as the owner chose on 2026-12-25: a page is 25 rows now, and with ten of them the short lists (port gaps, one
-- kind of warning sign) could be read to the end in a day. Pro stays as it is. Only for a site that has saved settings; a new one starts with
-- LIMITS.first (src/config.ts), which says the same. What is closed or without a limit stays so.
INSERT INTO admin_log (at, admin, what, target)
SELECT unixepoch() * 1000, 'deploy', 'limits', CASE WHEN json_extract(value, '$.on') THEN 'on' ELSE 'off' END FROM settings WHERE key = 'rules';
UPDATE settings SET at = unixepoch() * 1000, value = json_set(value, '$.features.ports.member', 2) WHERE key = 'rules' AND json_extract(value, '$.features.ports.member') > 0;
UPDATE settings SET at = unixepoch() * 1000, value = json_set(value, '$.features.signals.member', 3) WHERE key = 'rules' AND json_extract(value, '$.features.signals.member') > 0;
UPDATE settings SET at = unixepoch() * 1000, value = json_set(value, '$.features.terms.member', 4) WHERE key = 'rules' AND json_extract(value, '$.features.terms.member') > 0;
UPDATE settings SET at = unixepoch() * 1000, value = json_set(value, '$.features.publisher.member', 4) WHERE key = 'rules' AND json_extract(value, '$.features.publisher.member') > 0;
UPDATE settings SET at = unixepoch() * 1000, value = json_set(value, '$.features.lists.member', 5) WHERE key = 'rules' AND json_extract(value, '$.features.lists.member') > 0;
