# Operations

How the site is run: the daily jobs, settings, secrets, staging, releases, and what an administrator sets. To run a copy of your own, start with [Self-hosting](../README.md#self-hosting).

## Daily schedule

| When (JST) | What | Where |
| --- | --- | --- |
| 06:00 | `bun run scan` checks the sentinels, waits for the store's new sitemap (up to an hour), runs the whole scan, then the rolling re-read; done around 07:05 | GitHub Actions, [`scan.yml`](../.github/workflows/scan.yml) |
| right after | results committed to the private data repository | `daiyanze/nichedawn-data` |
| right after | the same day written to Cloudflare D1 | database `nichedawn` |
| after the scan, 08:50 and 12:30 | days that D1 lacks and the data repository has are copied again; nothing happens when none is missing | GitHub Actions, [`fill.yml`](../.github/workflows/fill.yml) |
| 07:30 | every Firefox add-on read from Mozilla's API and compared with the scan's terms | GitHub Actions, [`firefox.yml`](../.github/workflows/firefox.yml) |
| 08:00 | extra data taken in (if any), pages rebuilt and deployed | Worker `nichedawn`, [`deploy.yml`](../.github/workflows/deploy.yml) |
| 09:30 | the Worker checks that today's results are in D1, and sends the day's alerts | cron trigger, [`src/watch.ts`](../src/watch.ts), [`src/digest.ts`](../src/digest.ts) |

Each workflow can also be started by hand from the Actions tab. The deploy also runs on every push to `main`; a push to `develop` goes to the [staging site](#staging). The Worker serves the pages and answers lookups; it never runs the scan.

## Health checks

The parser finds its fields by their place in the store's data, so a store redesign would not crash the scan: it would write wrong numbers. Three checks guard against that and against a store that refuses us ([`src/health.ts`](../src/health.ts)):

- **Sentinels.** Before anything else the scan reads six old, well-known extensions and compares launch date, publisher and user count with what is known. Fewer than four reading as known stops the scan; nothing is saved.
- **Sitemap.** A list more than 5% shorter than the previous snapshot is a partial answer (everything missing would count as delisted). The scan stops.
- **The day.** After the results are written, `runs/<day>/health.json` lists the problems: nothing new (the store's sitemap was still the previous day's), more than 10% of the pages of one kind failed, the sitemap grew more than 5% in one step, or the store refused the re-read. The results are kept, and the last step of `scan.yml` (`bun run health`) fails the run.

A failed run is the alarm: GitHub e-mails the repository owner. Two more checks catch a scan that never ran: the daily deploy fails when today's results are missing, and the Worker's cron trigger looks for today in D1 and posts to Slack or by e-mail (the same secrets as the alerts; without them it only writes to the Worker's log).

**When a day does not reach D1.** The import is tried up to four times when the reason can pass (D1 busy with another import, the network). Then [`fill.yml`](../.github/workflows/fill.yml) (`bun run fill`) looks for the days of the last week that are in the data repository and not in D1, and copies them, the oldest first, then every later day again, because D1 keeps a count only when it differs from the one before. A reason that would not change, such as a statement D1 refuses, is not tried again at once: the run fails, GitHub e-mails the owner, and the 09:30 check says what the scan stopped with; the day is copied by itself once the fix is on `main`. The pages read that day (permissions, versions, ratings) are too much for the data repository, so the scan puts them in the backup bucket first (`details/<day>.jsonl.gz`). A day can be copied twice without repeating anything. To copy one again by hand, start the workflow with that day.

## Backups

Every Sunday at 04:00 JST, [`backup.yml`](../.github/workflows/backup.yml) exports the whole D1 database as SQL (`wrangler d1 export`) and packs the data repository's `runs/`, `catalog/` and `index/`, and puts both, gzipped, in the R2 bucket `nichedawn-backup` (`d1/<day>.sql.gz`, `data/<day>.tar.gz`). The first run makes the bucket and a rule that deletes objects after 180 days. It needs R2 enabled on the account and `CLOUDFLARE_API_TOKEN` with **Workers R2 Storage: Edit**. D1's own Time Travel covers the last 30 days on top of that. To restore: `wrangler d1 execute nichedawn --remote --file d1.sql` into an empty database.

The accounts database is copied apart from it, every day at 04:30 JST ([`accounts-backup.yml`](../.github/workflows/accounts-backup.yml), [`scripts/accounts-backup.ts`](../scripts/accounts-backup.ts)), to `accounts/<day>.sql.gz` in the same bucket. A copy is loaded into SQLite first and only uploaded when it is whole. On Sundays, and with `drill` by hand, the newest one is put into a new D1 database, every table is counted, and that database is deleted. The bucket deletes a copy after 29 days: the privacy policy promises that nothing of a deleted account is left after 30.

When something went wrong with the accounts:

1. The database is there and its data is wrong: `wrangler d1 time-travel restore nichedawn-accounts --timestamp <before it>`. That is exact to the minute, and takes back everything written since, orders too.
2. The database is gone: get the newest copy (`wrangler r2 object get nichedawn-backup/accounts/<day>.sql.gz --file a.sql.gz --remote`, then `gunzip`), `wrangler d1 create nichedawn-accounts`, `wrangler d1 execute nichedawn-accounts --remote --file a.sql`, and run the deploy.
3. Either way compare the orders since that moment with Stripe: what was paid in between is known only there. Accounts deleted since then are back and have to be deleted again.

## Configuration

Everything tunable lives in [`src/config.ts`](../src/config.ts).

| Setting | What it controls |
| --- | --- |
| `WATCH_TERMS` | terms checked every day whatever the detection finds |
| `HOSTS` | well-known products; the Terms page groups terms by them |
| `USER_AGENT` | how the scan names itself to the store; **change it in a fork** to point at your own repository |
| `SCAN` | batch sizes, requests in flight, retries, the daily caps (`maxNew`, `maxTerms`, `maxFollowed`, `matchCap`), retention days |
| `JUDGE` | every verdict threshold (taken, fresh, late, spam, crowded, …) |
| `OWN_EXTENSION` | the id of this site's own extension in the Chrome Web Store; the Wins page shows it apart from the rest once the scan has read it there |
| `WINS` | limits of what people send in for the Wins page, and how many it shows |
| `GAP`, `DEVS`, `CHECK` | thresholds for openings and bulk publishers; limits of the instant check |
| `LIMITS`, `PRO`, `SPONSOR` | the first daily limits of each feature, and the first prices; an administrator changes them on the site |
| `OFF_LIMITS`, `NEEDS_DEVICE` | categories that are always skipped, or capped at Watch |

Besides the uses a day (see [Accounts](#accounts)), requests are limited per visitor by the `ratelimits` bindings in [`wrangler.jsonc`](../wrangler.jsonc): 10 instant checks a minute, 60 requests a minute for the extension lookups, the boards and MCP together, 120 term and extension pages, 120 times asking who is logged in, and 20 tries at logging in ([`src/limit.ts`](../src/limit.ts)). With IPv6 a connection (/64) is one visitor. Over the limit the Worker answers 429. A Worker that cannot read the settings of the admin pages, because the accounts database does not answer, gives out no data (503) until it can. The counts are per Cloudflare location, so they are approximate.

## Secrets

They are needed only to run the scheduled scan and deploy in your own fork. The real site and staging have a GitHub environment each, `production` and `staging`: the same names there, with values of their own. What both use, and what belongs to no site, is a secret of the repository.

**In both environments** (**Settings → Environments**, then the environment):

| Name | Needed for |
| --- | --- |
| `LOGIN_GOOGLE_ID`, `LOGIN_GOOGLE_SECRET`, `LOGIN_GITHUB_ID`, `LOGIN_GITHUB_SECRET` (optional) | logging in with Google and GitHub (see [Accounts](#accounts)): an OAuth app for each site, staging's with the callback addresses `https://staging.nichedawn.com/api/auth/callback/google` and `…/callback/github` |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` (optional) | taking payments for Pro (see [Pro](#pro)); without them nobody can buy it. On staging the test keys of a Stripe sandbox, whose webhook goes to `/api/stripe` at the `workers.dev` address |
| `ANALYTICS_TOKEN` (optional) | a Cloudflare API token with Account Analytics Read and nothing else: the visitors page of the admin then shows the visits Cloudflare Web Analytics counted for that site's own address ([`src/visits.ts`](../src/visits.ts)) |

Never set one of these for the whole repository as well: a name the environment `staging` lacks would come from there, with the real site's value. [`staging.yml`](../.github/workflows/staging.yml) then leaves it out and warns.

**In the environment `production` only:**

| Name | Needed for |
| --- | --- |
| `RUN_JOBS_TOKEN` (optional) | a fine-grained GitHub token for this repository with Actions read and write: the admin pages can then start a scan, the Firefox comparison, a site update or a backup |
| `RESEND_KEY` (optional) | sending the scheduled mail (see [Scheduled mail](#scheduled-mail)) |
| `SLACK_WEBHOOK_URL` (optional) | daily alerts to Slack |
| `VIEW_PASSWORD` + variable `KEEP_PASSWORD=true` (optional) | keeps a copy private: every page and answer then needs the password (HTTP Basic with any user name, or `Authorization: Bearer <password>`). The web app manifest, the app icons and `robots.txt` stay open, because a browser fetches them without credentials when installing the app. Without `KEEP_PASSWORD` the deploy removes any password and anybody can open the site |

**For the repository** (**Settings → Secrets and variables → Actions**):

| Name | Needed for |
| --- | --- |
| `DATA_REPO_TOKEN` | fine-grained token with Contents read/write on the data repository only; the scan fails without it |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | Workers Scripts Edit and D1 Edit (plus Workers R2 Storage Edit for the weekly backup); without them D1 and deploy are skipped |
| `ADMIN_EMAILS` (optional) | who becomes an administrator, separated by commas |
| `TURNSTILE_SECRET` (optional) | the check for robots before a login code is mailed (see [Accounts](#accounts)): the secret key of a Cloudflare Turnstile widget (Managed) whose hostnames are both sites'. Its sitekey is no secret and is `TURNSTILE_KEY` in `wrangler.jsonc` and `staging.jsonc` |
| `ALERT_EMAIL_TO` (optional) | daily alerts by e-mail (see [Alerts](#alerts)) |
| `CWS_KEY`, variables `CWS_ITEM` and `CWS_PUBLISHER` (optional) | sending new versions of the extension to the Chrome Web Store ([how](../extension/README.md#publish-a-new-version)) |
| `DATA_REPO` (variable, optional) | the data repository as `owner/name` (default `daiyanze/nichedawn-data`) |

## Staging

The branch `develop` has a site of its own, the Worker `nichedawn-staging` ([`staging.jsonc`](../staging.jsonc)), to try changes before they go live. [`staging.yml`](../.github/workflows/staging.yml) uploads it on every push to `develop`.

1. Branch from `develop` and open the pull request against `develop`. Merged, it is on the staging site a few minutes later.
2. To go live, copy `develop` to a branch `go-live` (`git push origin origin/develop:refs/heads/go-live`), open a pull request from it to `main` and merge that with a merge commit. The copy is there because GitHub deletes a merged branch, which must not be `develop`; squashing would make the two branches disagree about what is already in.
3. An urgent fix can go straight to `main`. Merge `main` back into `develop` afterwards.

What it shares with the real site is the code and the data repository, which it only reads. The rest is its own:

- **Databases.** `nichedawn-staging` starts as a copy of the weekly backup, or of the data repository when there is none, and gets the days it lacks with each upload ([`scripts/staging.ts`](../scripts/staging.ts)). Run the workflow by hand with `reseed` to fill it anew. `nichedawn-accounts-staging` starts without anybody's account, and new migrations run there first. What is set on the admin pages (limits, prices) is copied from the real site once and can then be changed there; `reseed` copies it again.
- **Logging in.** A code by e-mail works at once. Google and GitHub need OAuth apps of their own (in the environment `staging`, see [Secrets](#secrets)), so the real site's keys stay off it.
- **Its counts.** The usage page counts in a dataset of its own, `nichedawn_usage_staging`, and the visitors page shows the visits to `staging.nichedawn.com` only, as the real site's shows only its own.
- **Its look.** The top right corner of every page is violet with STG on it, `[STG]` before the tab's title and a violet icon ([`src/mark.ts`](../src/mark.ts)); the icons in `web/icons-staging` take the place of those of the same name in `web/icons`.
- **Who gets in.** Whoever the Cloudflare Access application in front of `staging.nichedawn.com` lets in; there is no password. The Worker checks the signature of Access itself, with `ACCESS_TEAM` and `ACCESS_AUD` in `staging.jsonc`, so its `workers.dev` address is closed, and so is everything while those two are empty. Only `/api/stripe` and `/api/health` answer there without it.
- **What it cannot do** ([`src/staging.ts`](../src/staging.ts)). Mail goes to `ADMIN_EMAILS` and `ALERT_EMAIL_TO` only, with "[staging]" before the subject. A Stripe key that is not a test key is ignored. There are no daily jobs.

It has no scan of its own, so between uploads its newest day stands still. MCP clients, feed readers and the extension cannot pass Access: try those with `bun run dev`.

## Load test

[`load.yml`](../.github/workflows/load.yml) says how much the databases take. It uploads the site's code as a Worker of its own (`nichedawn-load`, [`load.jsonc`](../load.jsonc), [`src/load`](../src/load)) with an empty accounts database, makes 600 people, and asks for more and more at once: from 1 request up to 256, 15 seconds each, until too much goes wrong. The Worker and its database are deleted at the end, whatever happens. Nothing answers without the run's key.

- **To run it:** Actions, load, Run workflow. Until the file is on `main` there is no such button: push the commit to the branch `load-test` instead. A run takes about 20 minutes. Run it again when the way uses are counted changes, or after a big query is added.
- **What it asks** ([`scripts/load.ts`](../scripts/load.ts)): a use alone, a use paid with credits, the extension list, what is rising, the term list, an extension's page, a search, and a mix of them. `only` picks some.
- **What it says**, in the run's summary: up to how many requests a second 95 of 100 answers come in time (a second, or twice what one alone takes) and nothing goes wrong, the most a second at all, and "Counted wrong": the uses the database counted less those that were answered. Below 0, some were given for free; above 0, some were counted twice. It should be 0. `load-result.json` has the same numbers.
- **Where D1 stops.** Past a point it answers "D1 DB is overloaded. Too many resources consumed within a 10 second window", although the queries themselves run for well under a millisecond: each one costs something beside its own time. Steps shorter than 12 seconds do not show it. Fewer queries for a request (one `batch()` in place of several) move that point up. On 28 December 2026 it stopped at about 400 trips a second. A usual page took nine of them, and takes three since: a term list went from 41 a second to 139, an extension's page from 41 to 131, a use paid with credits from 49 to 126. A search went from 2.5 to 134, as it looks for names in the site's own files (`src/search.ts`) and not in D1.
- **What stops first now** is the accounts database, at about 400 trips a second: about 120 pages of any kind a second, with three trips each. On 28 December 2026 the lists, what is rising, an extension's page and a mix of them all went well up to there. The store's database no longer limits them: a page of the list not kept from the hour before takes it 1 to 2 ms, where it took so long before that 9 a second was too many. Most answers at the high steps were kept ones, so look at the "Scan: queries" column before comparing two runs. Don't merge to `develop` during a run: its staging deploy writes to the same database.
- **What it is not.** It never touches the real site or its databases; it refuses any other address. It reads staging's copy of the store, so staging is slow meanwhile, and a search there is faster than on the real site while that copy has fewer extensions. Answers the site keeps for an hour are kept here too, and a run asks for few different extensions, so an extension's page mostly shows what the accounts database takes. The limits per minute are off. All requests come from one place, so the times include the way from GitHub to Cloudflare.
- **To delete by hand** what a run that was cut off left behind: `bun run load clean`.

## Releases

Every merge to `main` goes live by itself (day to day, changes gather on `develop` first, see [Staging](#staging)); a version marks what has gathered since the last one, on the [Releases page](https://github.com/daiyanze/nichedawn/releases). [`CHANGELOG.md`](../CHANGELOG.md) has the same text.

1. `bun run release minor` (or `patch`, `major`) on a new branch from `develop` raises the number in `package.json` and drafts the version's part of `CHANGELOG.md` from the commits since the last tag.
2. Rewrite the draft for the people who use the site: what they can do now or what works again, a line each, grouped. Leave out admin pages and inner work. The tests fail until the draft line is gone.
3. Merge the pull request, then `develop` into `main`. Once that deploy has succeeded, [`release.yml`](../.github/workflows/release.yml) tags the commit and publishes the release.

| Part | Goes up when |
| --- | --- |
| major | something others built on stops working: an MCP tool, a feed, a data file or a setting of a self-hosted copy is removed or changes its meaning |
| minor | people can do something new |
| patch | only fixes |

The Chrome extension has its own number in [`extension/manifest.json`](../extension/manifest.json), which goes up when it is sent to the store ([how](../extension/README.md#publish-a-new-version)). Its package is attached to the newest release.

## Accounts

People log in with Google, GitHub or a six-digit code by e-mail ([`src/auth.ts`](../src/auth.ts), on [Better Auth](https://www.better-auth.com)); there are no passwords. Accounts live in their own D1 database, `nichedawn-accounts`; `bun run accounts` makes it and runs the files of `migrations/accounts` it has not run yet, and the deploy does that first. It has a backup of its own, every day (see [Backups](#backups)), and D1's Time Travel can put back any minute of the last 30 days.

The variable `LOGIN` in `wrangler.jsonc` turns accounts on: `off` (none, the site is open), `try` or `on`. Which features run at all is set on `/app/admin/features` ([`src/switches.ts`](../src/switches.ts)). Who may use what is then set by an administrator on `/app/admin/limits` ([`src/rules.ts`](../src/rules.ts)), without a deploy: for each feature ([`src/features.ts`](../src/features.ts)) no limit, a number of uses a day, or closed, once for everybody without Pro, with a login or without one, and once for those with it. A third number, "Money back up to", stops nobody: it is the limit for money back ("Free trial" below). The settings are only counted against until they are put in force there. Before anything is saved, `try` stops nobody and `on` asks for a login for all data. [`src/gate.ts`](../src/gate.ts) lists what stays open to everyone whatever is set; an address that neither file knows needs a login. A day is a UTC day, and people without a login are counted by a fingerprint of their network address that changes every day.

Each feature also has a main switch there. A stopped one is gone for everybody, administrators included: its addresses answer 403 or 404, its MCP tools are not listed, and no page speaks of it; its numbers wait for when it runs again. [`src/switches.ts`](../src/switches.ts) says how. A sentence about a feature in the landing page, the manual, `web/index.html` or `llms.txt` stands between `<!--on ports-->` and `<!--/on-->`, one in the app in `<On f="ports">`; links need nothing, dead ones are taken out. A new feature gets its words in [`web/lib/touches.ts`](../web/lib/touches.ts), which tells the administrator what stopping it takes away.

What a person follows is kept with their account ([`src/follows.ts`](../src/follows.ts)). Before each scan `bun run followed` reads the followed terms, each once and without whose they are, into `.wrangler/followed.json`, outside the data folder; the scan checks up to `SCAN.maxFollowed` of them a day besides its own, and only those at least one extension uses, because its results are public.

The addresses in the secret `ADMIN_EMAILS` are administrators once they log in; a change to the list counts from the next deploy. They get the admin pages at `/app/admin` ([`src/admin.ts`](../src/admin.ts)); the right is read from the database on every request, and each change they make is written to the table `admin_log`. The data pipeline page reads the table `runs` of the scan's database: the last step of the scan, Firefox, deploy and backup workflows writes down when it ran, how long each step took and what it found ([`scripts/ran.ts`](../scripts/ran.ts)). The monitoring page reads the Worker's own counts of requests, errors, limited requests, database queries and mails, by the hour and without who asked ([`src/traffic.ts`](../src/traffic.ts)); once a day the same counts can raise an alarm over the channels below ([`src/alarm.ts`](../src/alarm.ts)). The usage page shows how often each feature and MCP tool was used, from Workers Analytics Engine ([`src/usage.ts`](../src/usage.ts)); for people who are logged in the accounts database also keeps how often a day they used each feature, never what they looked up, and the page of a person shows it. Turn Analytics Engine on once in the Cloudflare dashboard before the first deploy, or take its two bindings out of `wrangler.jsonc`: the site works without them.

- A way to log in is offered once its keys are there. Codes by e-mail need no key, only the sender domain set up in Cloudflare (see [Alerts](#alerts)). Before a code is mailed, Cloudflare Turnstile checks that a person asks ([`src/human.ts`](../src/human.ts)), once the Worker has `TURNSTILE_SECRET`; without it, or when Turnstile does not answer the Worker, only the limits on codes hold. The deploy says when Turnstile does not know the key. Callback addresses for the OAuth apps: `<site>/api/auth/callback/google` and `<site>/api/auth/callback/github`.
- The extension and MCP clients send a personal token (`Authorization: Bearer nd_…`), feed readers use an address with a read-only key (`/feed.xml?k=ndf_…`). Both are made on the account page.

## Pro

Pro raises the daily limits and, as it is set at first, takes the sponsors off the page ("Sponsors" below). It is sold in two ways, each opened and priced by an administrator at `/app/admin/pro`: in US dollars by card, as a monthly or yearly subscription or a single day ([`src/prosub.ts`](../src/prosub.ts)), and in yuan with Alipay or WeChat Pay, for a day, 30 days or a year, which does not renew itself ([`src/pro.ts`](../src/pro.ts)). Each length can be taken off sale there too: the pricing table has a column for the free trial, one for a single day, and one for Pro in which a switch turns between a month and a year; with only one of those two sold there is no switch. Payment runs on Stripe's pages; Stripe reports it to `/api/stripe`. Until one of the ways is opened there is no `/pricing` page and nothing on the site mentions Pro. Until there are test keys the staging site sells nothing, but still shows the prices to look at: what is open at its `/app/admin/pro`, or both ways while neither is.

Credits ([`src/credits.ts`](../src/credits.ts)) are sold both ways too, but only administrators see them until one of them opens credits to everybody at `/app/admin/pro`. Then they are in the prices (a column of their own on the landing page, a slider on `/pricing`) and the legal pages, beside single days of Pro where those are sold too: a line there that begins with `<!--day-->` or `<!--credits-->` is for while that is sold, with `<!--no-day-->` or `<!--no-credits-->` for while it is not ([`src/legal.ts`](../src/legal.ts)). On the staging site they are open from the start. They are spent on their own when a day's uses of a feature are used up: 3 for an instant check or a listing check, 10 for a file, 1 for anything else, none for the feed, until an administrator sets other numbers at `/app/admin/pro`. One statement takes what a use costs or nothing, and a use without an answer gives it back. They are gone 180 days after they were paid, or the 30 to 180 days set on that page: Japan's Payment Services Act has rules for prepaid value that lasts longer than six months. Each order keeps the days it was made with, so a new number is only for credits bought after it. Administrators have no limits and so never spend any, until they turn on real charges for their own account on that page: then it is counted, charged and stopped like any other, on the site, with a token and in AI apps, while the admin pages stay open. A bar on every page says that it is on, sets the day's uses back to 0 and turns it off (`unlimited` in [`src/rules.ts`](../src/rules.ts)). Whoever has a single day of Pro can still start it once they are off sale.

## Free trial

A new account has the daily limits of Pro for its first 7 days ([`src/trial.ts`](../src/trial.ts)), and after it needs Pro: it keeps what everybody can use without a login, its settings, lists and purchases, and credits still work. An account that never had a trial is treated the same, also an administrator's while it has real charges on. The daily uses a login once gave are gone; their numbers stay on `/app/admin/limits` as "Money back up to" (`member` in the saved settings), because whoever paid was promised their money back up to there, and the pricing page shows them. Migration 0038 gave the 7 days to the accounts there were when this went live. At `/app/admin/free` an administrator turns it off, sets the days, and gives it to the accounts that never had one; at `/app/admin/users` they start or end it for one person. Each account keeps its own end, so a change of the settings holds for the accounts made after it. Accounts in their trial still count together by their connection (`takeRows`, `takeTerms`), which is what holds back somebody who makes many. A deleted account's trial is remembered for a year under a fingerprint of the mailbox.

## Removal requests

A publisher asks for a correction or a removal with the form at `/app/removal` ([`src/requests.ts`](../src/requests.ts)). A mail asks them to confirm the address, whoever runs the site is told over the channels below, and an administrator answers at `/app/admin/requests`. The form is open while `LOGIN` is not `off` and `ADMIN_EMAILS` is set, because nobody could see the requests otherwise; until then the page points to GitHub.

Removing an extension writes it to the table `removed` of the scan's database and deletes its rows there ([`src/removed.ts`](../src/removed.ts)); they are kept for 30 days so that it can be put back. Before each scan and deploy, `bun run removed` writes that list to `removed.json` in the data folder and takes the extensions out of the files there; the scan then leaves them out wherever it reads the store. The history of the data repository still has the older files.

## Sponsors

A sponsor stands for 30 days in the first row of the tables on Extensions, at the foot of the sidebar, under blog posts, or in the README. Somebody applies at `/app/sponsor/apply` (what it is and costs is on `/app/sponsor`), an administrator answers at `/app/admin/sponsors`, and the sponsor follows it on `/app/sponsor/mine` ([`src/sponsors.ts`](../src/sponsors.ts), [`src/places.ts`](../src/places.ts), the mails in [`src/sponsormail.ts`](../src/sponsormail.ts)). Payment is by hand: the administrator makes a payment link in Stripe for each one and marks it as paid; from then on it goes up and comes down by its dates.

Until an administrator opens it under "Places and prices" there, the pages, the addresses under `/api/sponsor` and every sponsor on the site are for administrators only. Prices, and whether a place is open or paused, are set in the same place, without a deploy. Which plans see no sponsor (an account without Pro, the trial, each length of Pro) is set under "Plans without sponsors" there: at first every length of Pro. `seesNone()` in `src/sponsors.ts` is the one place that decides it. The pricing page, the account page and the page for sponsors follow the setting, and the first two say nothing of sponsors while they are closed. Views and clicks are counted by the day and place in the accounts database, without who it was.

The place in the README is above "How it works". The picture and the link there never change: `/api/sponsor/github.svg` draws the sponsor of the day, or nothing, and `/api/sponsor/github` leads to them.

## Alerts

An alert is a term that became Build now or Watch (or went from Watch to Build now), or a new opening, compared with the day before.

- **Feed**: `/feed.xml` (Atom, last 30 days). Where the site asks for a login, the address carries a read-only key, made on the account page.
- **Slack**: set the secret `SLACK_WEBHOOK_URL` to an incoming webhook.
- **E-mail**: set `ALERT_EMAIL_TO` (comma-separated); mail goes through [Cloudflare Email Service](https://developers.cloudflare.com/email-service/). Set up the sender domain once in the Cloudflare dashboard (Email Sending, Onboard Domain). The sender is `FROM` in [`src/mail.ts`](../src/mail.ts). The templates are there too; `bun run mails` writes each one to a folder to look at.

The Worker sends both once a day at 09:30 JST ([`src/digest.ts`](../src/digest.ts)). A button on the admin's monitoring page sends a test mail and says what is missing when it cannot.

Trouble with the site itself is told as it happens, over the same channels:

- **A part is down.** The status page's Worker checks every minute; two failed checks in a row are an outage, and it says so then and once more when the part is back ([`src/status/tell.ts`](../src/status/tell.ts)). It has its own mail binding and settings, given to it by [`status.yml`](../.github/workflows/status.yml), so it does not need the site. At most 20 messages in 24 hours.
- **Many requests fail.** At each full hour the site looks at the hour that ended, and tells of the first one in which more than 1 in 100 requests failed, from 20 on. The 09:30 check still sums up the whole day.

## Scheduled mail

Somebody with an account can turn on a mail that tells every few days what changed since the last one for the terms and extensions they follow ([`src/weeklymail.ts`](../src/weeklymail.ts)). Without a change there is none. Every how many days (7 until changed), on which day and at what hour is set at `/app/admin/mail?tab=weekly`; each person is told from where their last mail ended, so a change of plan leaves no day out, and who turned it on at a longer interval keeps that. It is the feature `weekly` of the main switches and begins stopped. Three things have to be there before any goes out, and the same page says which are missing:

- the feature is started at `/app/admin/features`;
- the sender's name and postal address, typed in on that page: Japanese law wants them in each mail, and they are kept in the settings, not in this repository;
- the secret `RESEND_KEY` in the environment `production`: this mail goes through [Resend](https://resend.com), from the domain of `WEEKLY.from` in [`src/config.ts`](../src/config.ts), because Cloudflare Email Service takes transactional mail only.

The same page sends a sample to the administrator who presses the button. With the key it goes through Resend, which tries the key and the domain before anybody else gets a mail; without one, as always on staging, it goes through Cloudflare. Staging has no cron trigger, so there the page has one more button: it sends the scheduled mail itself at once, by the same code, to administrators only.

## New versions and open tabs

Open tabs move to a new version by themselves. Every open page keeps a WebSocket to `/api/live`, held by a Durable Object that sleeps in between ([`src/updates.ts`](../src/updates.ts)); the first request the new Worker answers wakes it, and it sends the new version to every page. The next link clicked then loads the new version, and a tab in the background for a minute loads its page again when that loses nothing typed and costs none of the day's uses ([`web/lib/update.ts`](../web/lib/update.ts)). The page being read is never reloaded. The version is a fingerprint of the app's code and style, so the daily deploy of new data alone changes nothing.

## Status page

The status page is a Worker of its own, `nichedawn-status` ([`src/status`](../src/status), [`status.jsonc`](../status.jsonc)), with its own D1 database, so a broken deploy of the site does not take it down too. Every minute it asks the site as a visitor would: the pages, `/api/health` (do the two databases answer, and which day of data is shown) and `/mcp`. A part counts as down after two failed checks in a row, each asked twice. Late data is shown, but not counted as time down. The page has the last 90 days of each part, the incidents and an Atom feed (`/feed.xml`), in English and Chinese (`/zh`).

[`status.yml`](../.github/workflows/status.yml) uploads it when its files change; `bun run status:deploy` does the same by hand and makes the database the first time. For an address on your own domain, add it to the Worker under Settings, Domains & Routes, and change it in `STATUS_PAGE` ([`src/home.ts`](../src/home.ts), where the site's `/status` leads), `STATUS_LINK` ([`web/lib/twins.ts`](../web/lib/twins.ts)) and the two footers.
