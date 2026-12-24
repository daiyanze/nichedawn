-- The weekly mail begins stopped: the administrator starts it once the sender and the key are there.
UPDATE settings SET value = json_set(value, '$.off', json(CASE WHEN json_extract(value, '$.off') IS NULL THEN '["weekly"]' ELSE json_insert(json_extract(value, '$.off'), '$[#]', 'weekly') END))
WHERE key = 'rules' AND NOT EXISTS (SELECT 1 FROM json_each(settings.value, '$.off') WHERE json_each.value = 'weekly');
