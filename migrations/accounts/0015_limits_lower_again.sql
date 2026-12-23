-- Fewer uses a day once more, as the owner asked on 2026-12-23. Only for a site that has saved settings; a new one starts with
-- LIMITS.first (src/config.ts), which says the same. The rest stays as it is.
INSERT INTO admin_log (at, admin, what, target)
SELECT unixepoch() * 1000, 'deploy', 'limits', CASE WHEN json_extract(value, '$.on') THEN 'on' ELSE 'off' END FROM settings WHERE key = 'rules';
UPDATE settings SET at = unixepoch() * 1000, value = json_set(value,
  '$.features.check.visitor', 1,
  '$.features.check.member', 3,
  '$.features.search.member', 5,
  '$.features.terms.member', 5,
  '$.features.lists.member', 15,
  '$.features.publisher.member', 5,
  '$.features.ports.member', 2,
  '$.features.signals.member', 2,
  '$.features.mcp.member', 5) WHERE key = 'rules';
