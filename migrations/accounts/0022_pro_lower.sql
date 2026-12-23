-- Fewer uses a day with Pro, as the owner agreed on 2026-12-23. Only for a site that has saved settings; a new one starts with
-- LIMITS.first (src/config.ts), which says the same. What a free login or nobody's login may do stays as it is.
INSERT INTO admin_log (at, admin, what, target)
SELECT unixepoch() * 1000, 'deploy', 'limits', CASE WHEN json_extract(value, '$.on') THEN 'on' ELSE 'off' END FROM settings WHERE key = 'rules';
UPDATE settings SET at = unixepoch() * 1000, value = json_set(value,
  '$.features.check.pro', 30,
  '$.features.search.pro', 100,
  '$.features.terms.pro', 100,
  '$.features.publisher.pro', 100,
  '$.features.lists.pro', 300,
  '$.features.ports.pro', 50,
  '$.features.signals.pro', 50,
  '$.features.feed.pro', 100,
  '$.features.download.pro', 5,
  '$.features.mcp.pro', 150) WHERE key = 'rules';
