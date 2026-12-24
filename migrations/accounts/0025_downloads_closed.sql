-- Files are no longer part of a free account or of Pro, as the owner asked on 2026-12-24. Only for a site that has saved settings; a new
-- one starts with LIMITS.first (src/config.ts), which says the same. /app/admin/limits opens them again.
INSERT INTO admin_log (at, admin, what, target)
SELECT unixepoch() * 1000, 'deploy', 'limits', CASE WHEN json_extract(value, '$.on') THEN 'on' ELSE 'off' END FROM settings WHERE key = 'rules';
UPDATE settings SET at = unixepoch() * 1000, value = json_set(value,
  '$.features.download.visitor', 0,
  '$.features.download.member', 0,
  '$.features.download.pro', 0) WHERE key = 'rules';
