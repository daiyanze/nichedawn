-- The language a person reads, "en" or "zh": the one of the pages at their first visit after a login, and their own choice from
-- then on. NULL until then. Whoever writes to people with an account goes by it (src/mailing.ts).
ALTER TABLE user ADD COLUMN lang TEXT;

-- A mail and a template are in both languages from now on: subject and body are the English, these the Chinese. The old column
-- lang says nothing any more.
ALTER TABLE mailings ADD COLUMN subject_zh TEXT NOT NULL DEFAULT '';
ALTER TABLE mailings ADD COLUMN body_zh TEXT NOT NULL DEFAULT '';
UPDATE mailings SET subject_zh = subject, body_zh = body, subject = '', body = '' WHERE lang = 'zh';
ALTER TABLE mail_templates ADD COLUMN subject_zh TEXT NOT NULL DEFAULT '';
ALTER TABLE mail_templates ADD COLUMN body_zh TEXT NOT NULL DEFAULT '';
UPDATE mail_templates SET subject_zh = subject, body_zh = body, subject = '', body = '' WHERE lang = 'zh';
-- The templates that came in pairs become one each, as they read now; one whose partner was deleted stays alone.
UPDATE mail_templates SET
  subject = coalesce((SELECT e.subject FROM mail_templates e WHERE e.id = replace(mail_templates.id, '-zh', '-en')), ''),
  body = coalesce((SELECT e.body FROM mail_templates e WHERE e.id = replace(mail_templates.id, '-zh', '-en')), ''),
  at = max(at, coalesce((SELECT e.at FROM mail_templates e WHERE e.id = replace(mail_templates.id, '-zh', '-en')), 0))
  WHERE id LIKE 'start-%-zh' AND lang = 'zh';
DELETE FROM mail_templates WHERE id LIKE 'start-%-en' AND lang = 'en' AND EXISTS (SELECT 1 FROM mail_templates z WHERE z.id = replace(mail_templates.id, '-en', '-zh') AND z.lang = 'zh');
