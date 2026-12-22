-- Mail an administrator writes to people with an account, on /app/admin/mail (src/mailing.ts). Times are in ms.
CREATE TABLE mail_templates (id TEXT NOT NULL PRIMARY KEY, name TEXT NOT NULL, lang TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, at INTEGER NOT NULL);
-- must: it also goes to people who turned these mails off.
CREATE TABLE mailings (id TEXT NOT NULL PRIMARY KEY, at INTEGER NOT NULL, admin TEXT NOT NULL, lang TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, must INTEGER NOT NULL);
CREATE INDEX mailings_at ON mailings (at);
-- Who each one goes to. state: wait, busy (being sent), sent, failed, unsure (stopped half way: it may have gone out), off (left out: they turned these mails off).
CREATE TABLE mail_to (mailing TEXT NOT NULL, user_id TEXT NOT NULL, state TEXT NOT NULL, at INTEGER, error TEXT, PRIMARY KEY (mailing, user_id)) WITHOUT ROWID;
CREATE INDEX mail_to_user ON mail_to (user_id);
CREATE INDEX mail_to_at ON mail_to (at);
-- People who do not want these mails.
CREATE TABLE mail_off (user_id TEXT NOT NULL PRIMARY KEY, at INTEGER NOT NULL) WITHOUT ROWID;

-- Templates to begin with; they can be changed and deleted on the page.
INSERT INTO mail_templates (id, name, lang, subject, body, at) VALUES
('start-work-en', 'Planned maintenance', 'en', 'Nichedawn will be down for a short while on DATE', 'Hello {name},

Nichedawn will be down on DATE from TIME to TIME (UTC) while we work on it. The extension and personal tokens will not answer either.

Your account and the list you follow stay as they are. There is nothing you need to do.', 0),
('start-work-zh', '计划维护', 'zh', 'Nichedawn 将在【日期】短暂停机', '{name}，你好：

【日期】【开始时间】到【结束时间】（日本时间）Nichedawn 会停机维护，期间网站、插件和个人令牌都不能用。

你的账号和关注列表不受影响，不需要做任何操作。', 0),
('start-fixed-en', 'A problem is fixed', 'en', 'Fixed: WHAT WENT WRONG', 'Hello {name},

From TIME to TIME on DATE, WHAT WENT WRONG. It works again now.

What it means for you: WHAT THEY SHOULD KNOW OR DO.

We are sorry for the trouble.', 0),
('start-fixed-zh', '故障已修复', 'zh', '已修复：【什么问题】', '{name}，你好：

【日期】【开始时间】到【结束时间】，【什么问题】。现在已经恢复正常。

对你的影响：【需要知道或要做的事】。

给你带来不便，很抱歉。', 0),
('start-terms-en', 'Terms or privacy change', 'en', 'Our terms change on DATE', 'Hello {name},

Our [terms](https://nichedawn.com/legal/terms) and [privacy policy](https://nichedawn.com/legal/privacy) change on DATE. What is different:

- FIRST CHANGE
- SECOND CHANGE

If you do not agree, you can delete your account on the [account page](https://nichedawn.com/app/account) before then.', 0),
('start-terms-zh', '条款或隐私政策变更', 'zh', '服务条款将在【日期】更新', '{name}，你好：

我们的[服务条款](https://nichedawn.com/legal/zh/terms)和[隐私政策](https://nichedawn.com/legal/zh/privacy)将在【日期】更新，变化如下：

- 【第一处变化】
- 【第二处变化】

如果不同意，可以在那之前到[账号页](https://nichedawn.com/app/account)删除账号。', 0);
