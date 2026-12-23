-- Fewer uses a day for people with a login, as the owner asked on 2026-12-23: the free login is for trying the site. Only for a
-- site that has saved settings; a new one starts with LIMITS.first (src/config.ts), which says the same. The rest stays as it is.
INSERT INTO admin_log (at, admin, what, target)
SELECT unixepoch() * 1000, 'deploy', 'limits', CASE WHEN json_extract(value, '$.on') THEN 'on' ELSE 'off' END FROM settings WHERE key = 'rules';
UPDATE settings SET at = unixepoch() * 1000, value = json_set(value,
  '$.features.check.member', 5,
  '$.features.search.member', 20,
  '$.features.terms.member', 20,
  '$.features.lists.member', 40,
  '$.features.publisher.member', 20,
  '$.features.ports.member', 20,
  '$.features.signals.member', 20,
  '$.features.feed.member', 24,
  '$.features.download.member', 1,
  '$.features.mcp.member', 10) WHERE key = 'rules';
