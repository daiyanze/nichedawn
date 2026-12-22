-- One mailbox, one account (src/mailbox.ts): the address without what is after "+", and for Gmail without dots.
ALTER TABLE user ADD COLUMN mailbox TEXT;
UPDATE user SET mailbox = lower(email);
UPDATE user SET mailbox = substr(mailbox, 1, instr(mailbox, '+') - 1) || substr(mailbox, instr(mailbox, '@')) WHERE instr(mailbox, '+') > 1 AND instr(mailbox, '+') < instr(mailbox, '@');
UPDATE user SET mailbox = replace(substr(mailbox, 1, instr(mailbox, '@') - 1), '.', '') || '@gmail.com' WHERE mailbox LIKE '%@gmail.com' OR mailbox LIKE '%@googlemail.com';
-- Accounts that already share a mailbox all stay; the oldest holds its key.
UPDATE user SET mailbox = NULL WHERE EXISTS (SELECT 1 FROM user o WHERE o.mailbox = user.mailbox AND (o."createdAt" < user."createdAt" OR (o."createdAt" = user."createdAt" AND o.id < user.id)));
CREATE UNIQUE INDEX user_mailbox ON user (mailbox);
