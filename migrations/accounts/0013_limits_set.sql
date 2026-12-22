-- The settings of /app/admin/limits as the owner chose them on 2026-12-23. Only for a site that has saved settings: a new one
-- starts with LIMITS.first (src/config.ts), which says the same. Whether they are in force stays as it is.
INSERT INTO admin_log (at, admin, what, target)
SELECT unixepoch() * 1000, 'deploy', 'limits', CASE WHEN json_extract(value, '$.on') THEN 'on' ELSE 'off' END FROM settings WHERE key = 'rules';
UPDATE settings SET at = unixepoch() * 1000, value = json_set(value, '$.features', json('{
  "today": {"visitor":0,"member":null},
  "check": {"visitor":3,"member":10},
  "term": {"visitor":0,"member":null},
  "terms": {"visitor":0,"member":100},
  "extension": {"visitor":0,"member":null},
  "search": {"visitor":0,"member":100},
  "lists": {"visitor":0,"member":100},
  "publisher": {"visitor":0,"member":100},
  "ports": {"visitor":0,"member":100},
  "signals": {"visitor":0,"member":100},
  "reports": {"visitor":0,"member":null},
  "record": {"visitor":null,"member":null},
  "replay": {"visitor":0,"member":null},
  "following": {"visitor":0,"member":null},
  "feed": {"visitor":0,"member":100},
  "download": {"visitor":0,"member":3},
  "mcp": {"visitor":0,"member":50}
}')) WHERE key = 'rules';
