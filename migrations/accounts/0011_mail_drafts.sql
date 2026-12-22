-- Mails that are still being written are kept in the same table as the sent ones, so they are in the same list (src/mailing.ts).
-- A person chosen for a draft is in mail_to with the state "pick" until it is sent.
ALTER TABLE mailings ADD COLUMN draft INTEGER NOT NULL DEFAULT 0;

INSERT INTO mail_templates (id, name, lang, subject, body, at) VALUES
('start-limits-en', 'Limits change', 'en', 'Daily limits change on DATE', 'Hello {name},

From DATE, some features of Nichedawn can be used a set number of times a day:

- FEATURE: NUMBER a day

Your [account page](https://nichedawn.com/app/account#uses) shows what you have left today.', 0),
('start-limits-zh', '每日次数变更', 'zh', '每日使用次数将在【日期】调整', '{name}，你好：

从【日期】起，部分功能每天可以使用的次数会调整：

- 【功能】：每天【次数】次

今天还剩多少，可以在[账号页](https://nichedawn.com/app/account#uses)查看。', 0),
('start-account-en', 'About your account', 'en', 'About your Nichedawn account', 'Hello {name},

WHAT HAPPENED with your account on DATE.

What to do: WHAT THEY SHOULD DO.', 0),
('start-account-zh', '关于你的账号', 'zh', '关于你的 Nichedawn 账号', '{name}，你好：

【日期】，你的账号【发生了什么】。

需要你做的：【要做的事】。', 0);
