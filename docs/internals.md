# Internals

How the code is laid out and how each part works. What visitors need to know is in the [User Manual](guide/en).

## Project layout

```text
.
├── src/                  scan pipeline and the Worker
│   ├── flow.ts           scan order: sitemap, diff, details, terms, lookups, evidence, report
│   ├── pipeline.ts       each stage of the scan
│   ├── cws.ts            parsing the store's pages
│   ├── terms.ts          finding terms that cluster in new launches
│   ├── check.ts          statistics of one term over its extensions
│   ├── judge.ts          Build now / Watch / Skip rules (stored as GO / WATCH / SKIP)
│   ├── score.ts          status, 0–100 early score and tags of every term
│   ├── extra.ts          the optional extra data source
│   ├── gate.ts           who may read which address
│   ├── rules.ts          who may use each feature and how often a day (features.ts lists the features)
│   ├── home.ts           the site's own address, and the redirect from its earlier ones
│   ├── auth.ts           logging in; account.ts the account API, tokens.ts personal tokens
│   ├── pro.ts            Pro: buying it, refunds; prosub.ts the subscription, credits.ts what is spent past the daily limits, pricing.ts the prices on the landing page and /pricing
│   ├── admin.ts          the admin pages' answers
│   ├── today.ts          the lists of the Today page
│   ├── signals.ts        warning signs on big extensions
│   ├── amo.ts, stores.ts Firefox add-ons, and the terms open there
│   ├── follow.ts, follows.ts  what a visitor follows, its feed, and the copy kept with the account
│   ├── wins.ts           the Wins page: what people send in, and the admin's answers
│   ├── launch.ts         the launch helper: the places, their rules and the prompts
│   ├── replay.ts         the term finder run on the past year
│   ├── summary.ts        the public summary of a term's and an extension's page
│   ├── blog.ts, manual.ts, report.ts, recordpage.ts, legal.ts, landing.ts, llms.ts  the plain pages the build writes
│   ├── status/           the status page, a Worker of its own
│   ├── gaps.ts           openings: delisted or stale leaders
│   ├── brief.ts          the term brief and the prototype prompt
│   ├── record.ts         days left, follow-up readings, track record
│   ├── weekly.ts         the week in one page
│   ├── devs.ts           publishers and bulk launchers
│   ├── alerts.ts         what is new on a day; feed, Slack and e-mail text
│   ├── backfill.ts       reading the whole store once
│   ├── refresh.ts        which extensions the daily re-read takes
│   ├── names.ts          the store's name list, as the instant check reads it
│   ├── live.ts           the instant check
│   ├── items.ts          extensions by name or id, and their icons, from D1
│   ├── boards.ts         new, gone and rising extensions of the whole store, from D1
│   ├── mcp.ts            the MCP endpoint
│   ├── agent.ts          how an agent adds it: the /agent page's texts and /agent.md
│   ├── limit.ts          per-visitor limits on the API paths
│   ├── health.ts         sentinels and the day's health (is the scan to be trusted?)
│   ├── mail.ts           every mail the site sends: the shared frame, the login code, sending through Cloudflare
│   ├── requests.ts       corrections and removals asked for by publishers: the form and its admin page
│   ├── sponsors.ts       sponsors: applications, the admin's answers, what is shown where, the counts (places.ts, sponsormail.ts)
│   ├── removed.ts        taking an extension off the site, and putting it back
│   ├── watch.ts          the Worker's daily check that the scan arrived
│   ├── digest.ts         sends the day's alerts to Slack and by mail
│   ├── store.ts, csv.ts  where the files go, and CSV both ways
│   ├── config.ts         watch terms, User-Agent and every threshold
│   └── index.ts          the site's Worker: pages, /data/, /api/*, /icon/<id>, the feeds and /mcp
├── lean/                 the small front-end kit the site runs on: router, data, palette, keys (lean/README.md)
├── web/                  the site (bundled by Bun, built on lean/)
│   ├── index.html        the shell: rail, panel and the icon slots the build fills
│   ├── app.ts            the shell: rail, theme, start-up, the router
│   ├── pages/            one file per address, the path is the address (lean's convention routing):
│   │                     under /app: index.tsx is /, terms.tsx /terms, day/[day].tsx /day/<day>; each exports the page as
│   │                     default, and reads() (files fetched when a link to it is pointed at), loading, error.
│   │                     Pages and parts are written in JSX (.tsx, lean's runtime); charts stay SVG strings
│   ├── routes.gen.ts     the routes, written from pages/ by lean/fsroutes.ts (`bun run routes`; the build does it)
│   ├── components/       parts drawn on pages: data table, date picker, pager, charts (termchart, itemchart,
│   │                     smooth, compare), the brief, alert chips, ui.tsx (chips, help), icons.ts
│   ├── lib/              no drawing: site.ts (outlet, show, loader, fmt, title, go), links.ts, files.ts, model.ts (status,
│   │                     score, filters), reading.ts, tableview.ts, kit.ts, docvars.ts, steps.ts, days.ts, devs.ts
│   ├── shell/            around the pages: palette.ts (palette and shortcuts), i18n.ts and zh.ts (中文), install.ts
│   ├── landing/, blog/   the landing page, and the frame of the blog and the other plain pages
│   ├── icons/            the tab and app icons
│   ├── manifest.webmanifest  the installable app
│   └── app.css
├── extension/            the Chrome extension (extension/README.md)
├── docs/                 the User Manual, blog posts and legal pages, as Markdown; writing/ is how articles are written, in English and Chinese
├── scripts/
│   ├── scan.ts           bun run scan
│   ├── judge.ts          bun run judge
│   ├── rescore.ts        bun run rescore
│   ├── extra.ts          bun run extra
│   ├── health.ts         bun run health
│   ├── backfill.ts       bun run backfill
│   ├── backfill-import.ts  bun run backfill:import
│   ├── firefox.ts        bun run firefox: Firefox add-ons into D1, compared with the scan's terms
│   ├── portins.ts        bun run portins: what Chrome has next to the big Firefox add-ons, into D1 (port_items)
│   ├── replay.ts         bun run replay
│   ├── d1.ts             bun run d1, and the D1 tables
│   ├── accounts.ts       bun run accounts: the accounts database
│   ├── followed.ts       bun run followed: the terms people follow, for the scan
│   ├── removed.ts        bun run removed: takes removed extensions out of the data files
│   ├── release.ts        bun run release: the next version and its changelog
│   ├── staging.ts        bun run staging:data: fills the staging site's database
│   └── build.ts          bun run build
├── migrations/accounts/  the tables of the accounts database
├── test/                 bun test
└── .github/workflows/    scan, fill, firefox, deploy, staging, backup, accounts-backup, status, extension, release, ci; by hand: replay, rescore, icons, backfill-d1
```

## Verdicts

The rules in [`src/judge.ts`](../src/judge.ts) ask whether people install the new extensions of a term. One is *growing* when it has the term in its name, launched in the last 120 days, has 100+ users and gained 10+ a day since. The first row that fits decides:

| Check | Result |
| --- | --- |
| Off-limits category (downloaders, DRM, VPN/ad block, social scraping) | SKIP |
| A relevant extension older than 120 days has 10,000+ users, or a new one has and nothing else is growing | SKIP, taken |
| No new entrants | SKIP, no wave |
| Eight or more entrants with almost no users, and fewer than two publishers growing | SKIP, generated spam |
| Nothing growing | SKIP |
| Two or more publishers growing, and the first entrant at most 45 days old | **Build now** (`GO`) |
| At least one growing | **Watch** (`WATCH`) |

A term is held at Watch when a new extension already has 10,000+ users, when most entrants have almost no users, or when it needs hardware to test.

The rules have a version, `JUDGE.rule` in [`src/config.ts`](../src/config.ts): raise it when a change makes other calls. It is written with every verdict (`rule` in `judged.csv` and `briefs.json`, the seventh number in `index/terms.json`; days without it are version 1), and the track record counts each version apart. Published days are never judged again. The staging deploy judges its own copy of the latest day again when that day was judged by an older version, so a change can be seen before it is live.

## The reading of every term

Next to the verdict, the scan gives every term a status, a 0–100 early score and tags ([`src/score.ts`](../src/score.ts)). They are worked out for skipped terms too, so any two terms can be compared. They are in `judged.csv` and the D1 table `scores`.

| Status | Meaning |
| --- | --- |
| Taken | an extension with 10,000+ users holds the term |
| Suspected spam | many entrants, almost no users |
| Crowded | ten or more entrants already |
| New | the first entrant is at most 7 days old |
| Heating | older, and the leader or another new extension is growing |
| Dormant | no entrants, only noise, or nothing is growing |

| Part of the early score | Points | How |
| --- | --- | --- |
| How early (`s_early`) | 0–40 | 40 when the first entrant has just appeared, 0 at day 45 |
| Leader growth (`s_growth`) | 0–40 | 40 when the leader gains 100+ users a day, less in proportion |
| Room for followers (`s_followers`) | 0 or 20 | nobody has followed yet, or the best follower gains 10+ users a day |

Tags state facts: `restricted`, `needs-device`, `single-publisher`, `no-follower`, `followers-growing`, `followers-stuck`.

The site explains all of this to visitors in its User Manual (`/app/method`, written in [`docs/guide/`](guide), one Markdown file per page and language), with the thresholds filled in from the code at build time ([`web/lib/docvars.ts`](../web/lib/docvars.ts)). Only the theme of a term is still worked out in the browser ([`web/lib/model.ts`](../web/lib/model.ts)).

## Backfill: read the whole store once

The daily scan only reads extensions that are new or that match a term, so it knows the launch date and full name of a small part of the store. The backfill reads the detail page of every extension once, on your own machine:

```sh
# read every extension into ./backfill (about 415,000 pages, 4 at a time; roughly half a day)
bun run backfill [OUT_DIR] [--limit N] [--connections N]

# copy the result into the data repository's checkout and into D1
bun run backfill:import [OUT_DIR] [DATA_DIR] [--local] [--no-d1] [--no-data]
```

`backfill` can be stopped with Ctrl-C and run again: it goes on where it stopped, and tries failed pages again. Each page read is one line in `OUT_DIR/items.jsonl`; ids the store no longer shows go to `OUT_DIR/gone.txt`. It stops by itself after 40 failed pages in a row. `backfill:import` writes `DATA_DIR/backfill/items-<a..p>.csv` (commit and push the data repository yourself) and fills the D1 tables `items` and `users`; it needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` unless `--local` or `--no-d1` is given. Both keep the newer reading of an extension, so importing twice is safe.

After the backfill, the daily scan keeps the store-wide data current by itself: once the day's results are written it reads again, in tiers by age, every extension launched in the last 30 days, a third of those launched in the last 90 days, and a fourteenth of the rest (`REFRESH.first`), chosen from the id so no ledger is needed; the youngest come first. With the whole store's launch dates in the catalog that is about 80,000 pages a day, roughly 55 minutes at the scan's pace. An administrator turns this off or sets other ages, intervals and a daily maximum at `/app/admin/reread` ([`src/rereadset.ts`](../src/rereadset.ts)); the scan takes them from the accounts database before it starts, and every text of the site that names a day count comes from the same settings ([`src/reread.ts`](../src/reread.ts)). It is bounded (the daily maximum, `REFRESH.maxMinutes`, two tries a page, and it stops when a batch mostly fails), so it cannot cost the day its results.

To preview with real data, clone the data repository and point `DATA_DIR` at it.

## Data

`DATA_DIR` is a clone of the data repository.

| Path | Contents | Kept |
| --- | --- | --- |
| `snap/` | the last two sitemap snapshots (one `id<TAB>slug` per line) and `LATEST` | 2 snapshots |
| `catalog/items.json` | every extension whose detail page has been read, with when it was first seen | rolling |
| `runs/<day>/` | `evidence.json` (the extensions found for each term), `report.csv`, `judged.csv`, `new.csv` (every new extension with details), `summary.md`, `new.txt`, `gaps.json` (openings), `briefs.json`, `day.json`, `health.json`, `wins.json` (users of the extensions on the Wins page) | 30 days |
| `extra/<day>.json` | optional extra evidence, `{ "<term>": [Item, ...] }` | 30 days |
| `index/days.json`, `index/terms.json` | the days of the Scan log, and each term's readings on them | 100 days |
| `index/replay.json`, `index/payoff.json` | the past year replayed, and what launching late cost in it | rewritten daily |
| `reports/` | the weekly reports | always |
| `removed.json` | the extensions taken off the site on request | rewritten daily |
| `runs/<day>/refresh.csv`, `gone.txt` | the extensions the rolling re-read got that day (the backfill's columns), and the ids that left the sitemap | 30 days |
| `backfill/items-<a..p>.csv` | every extension read by `bun run backfill`: name, users, rating, category, created, updated, site, publisher id, the one-line summary, day read | until the next backfill |

The build also writes `data/index/history.json` (term, then day, then status and early score) from each day's `judged.csv`; the term page's status band reads one term of it through `/api/term`; it also writes `latest.csv` (every term as of its latest scan). None of these, nor `briefs.json`, `judged.csv` and `index/terms.json`, is handed out whole: the Worker filters and sorts them and gives a page at a time ([`src/termlist.ts`](../src/termlist.ts)), and counts how many different terms one person is shown in a day ([`src/seen.ts`](../src/seen.ts)).

D1 tables: `days`, `judged`, `scores` (status, early score and tags of each term), `report`, `new_items`, `entrants`, `gaps`, `extra_items` for the extra data source, `items` (one row per extension: filled by the backfill, then kept current by each day's new extensions and re-reads), `items_gone` (ids that left the store, with the day), `users` (an extension's user count, one row each time it changed), `icons` (the address of an extension's icon on Google's image server; the picture itself is never stored), `details`, `changes` and `ratings` (the rest of an extension's page, and how it moved: name, summary, permissions, version, publisher), `tallies` and `places` (the store counted once after each day's import, so that pages do not walk all of `items`: D1 bills rows read), `rising` (the extensions whose last reading is above the one before, worked out in the same import), `name_terms` (how many extension names carry each term, counted after the import), `store_items` and `term_stores` (Firefox add-ons, and what Firefox has under each term), `removed` (see [Removal requests](operations.md#removal-requests)) and `runs` (each run of the workflows). Accounts have a database of their own (see [Accounts](operations.md#accounts)).

### Extra data source

Anything that knows which extensions belong to a term can add them. Write rows to the D1 table `extra_items(day, term, source, items)`, or drop `extra/<day>.json` into the data directory. The deploy job pulls the day's rows into that file with `bun run extra`, re-judges with `bun run judge` and republishes; an extension listed both ways counts once. With no rows, nothing happens. Details are at the top of [`src/extra.ts`](../src/extra.ts).

## Instant check

`GET /api/check?term=<term>` judges any term with the rules of the daily scan, and the `/app/check` page shows the answer. The build writes the store's name list (every id with the words of its name, from the latest snapshot and the catalog) to `/data/names/`; the Worker finds the extensions with every word of the term in their name (the newest `SCAN.matchCap`, 60), takes the scan's reading from the catalog when it is recent enough (3 days for an extension launched in the last 30 days, 35 days for any other, which the rolling re-read keeps), and reads the store page of the rest itself, at most `CHECK.maxLive` (15) pages per check, 4 at a time, as `USER_AGENT`. If the store answers 429 or 503, or a page with no data (a block or captcha page), it stops reading, answers from the catalog, and reads no store pages for `CHECK.busyMinutes` (30) in that Cloudflare location; the page says so. An answer is cached for a day per term, or for an hour when it is a first look or the store was throttling. Set the Worker variable `LIVE_CHECK` to `off` to answer from the catalog only. `/api/check` has its own per-visitor limit (`LIMIT_CHECK`, 10 a minute). All people together read at most `caps.live` store pages a day; after that an answer comes from the catalog and carries `capped: true`.

The data as a whole is not handed out. Every extension in an answer of the lists, searches, extension pages and the MCP tools counts as a row, and one person gets so many rows a day, and so many in 30 days, whatever they pay (`capsOf` in [`src/rules.ts`](../src/rules.ts), set on `/app/admin/limits`); accounts without Pro behind one connection also share a number. Files under `/data/` that no page needs, the name list among them, answer 404 (`internal` in [`src/features.ts`](../src/features.ts)): a new file is closed until it is named there. Downloads belong to no account since migration 0025; the links to files show only while they are open to the reader.

Every list goes out a page at a time ([`src/lists.ts`](../src/lists.ts), [`src/boards.ts`](../src/boards.ts), [`src/termlist.ts`](../src/termlist.ts)): the Worker filters, sorts and cuts it, and a page is `LIST.rows` (25) rows on the site and for AI apps alike. In the extension lists, the keyword lists, publishers, port gaps and warning signs every page asked for is one use of the day, also another order or filter; a browser keeps a page for an hour, so going back to it asks for nothing. Once the day's uses are used up a page takes credits, never before. Whoever has the credits for one more page also goes on past a free account's own rows and terms of the day, to the numbers of Pro (`within` in [`src/index.ts`](../src/index.ts)).

## Term brief and prototype prompt

`report` writes `runs/<day>/briefs.json`, one brief per checked term ([`src/brief.ts`](../src/brief.ts)): the product the term is about, days since the first entrant and days left before it is too old for Build now, the five biggest extensions with users, age, rating, last update and publisher, the leader's visible weak points, and the words rivals put next to the term. `/app/term?t=` shows it; for a term no scan has checked, the page falls back to the instant check. Nothing calls a language model: the brief says what the store shows, not what reviews say.

The prototype prompt is the same data in a fixed template, with the limits spelled out (Manifest V3, fewest permissions, no data leaves the browser) and an empty "what makes mine different" section to fill in before running it. The MCP tool `get_brief` returns the brief and the prompt.

## Wins

People send in what they built at `/app/wins/new` with a login; an administrator shows or declines it at `/app/admin/wins` ([`src/wins.ts`](../src/wins.ts), table `wins` of the accounts database). The page keeps apart what the store says (launch day, users), what the scan says (the day the term was first checked, its call before the launch) and what the author says. `bun run followed` gives the scan the ids that are shown: it reads them every day and keeps their users in `runs/<day>/wins.json`, which `bun run d1` puts into `users`.

## Openings

Three signals, written to `runs/<day>/gaps.json` and shown on the day page:

- **Delisted**: an extension with `GAP.minUsers` (1,000) or more users left the store since the previous snapshot. Only extensions the scan has read before can be reported, so coverage grows with the catalog.
- **Stale leader**: the biggest extension of a term has `GAP.minUsers` or more users and no update for `GAP.staleDays` (365).
- **Low-rated leader**: the biggest extension of a term has `GAP.minUsers` or more users and a rating under `GAP.lowRating` (3.5) from at least `GAP.minRatings` (10) ratings.

## Extensions

`/app/items` lists every extension the scan has read as one table, the biggest first: every column sorts, and the boxes under the column names filter it (words of a name, a range of users, rating or ratings, a category, ranges of the launch, update and missing-since days). The view lives in the address, so a filtered list can be shared. It is the fourth board of [`src/boards.ts`](../src/boards.ts) (`GET /api/board?kind=all`, and the MCP tool `list_extensions`). The box above the table finds extensions by the words of their name, by id or by store address, and `/app/item?id=` shows one: its listing facts, the user counts kept for it as a chart and a table, the change over a week and a month, whether it left the store, and the publisher's other extensions. The Worker answers both pages from D1 ([`src/items.ts`](../src/items.ts): `GET /api/items?q=` and `GET /api/item?id=`, each cached for an hour); `wrangler.jsonc` binds the database by name.

The scan does not read every extension every day. One launched in the last 30 days is read every day, one launched in the last 90 days about every 3 days, any other about every 14 (until an administrator sets others), and a count is kept only when it changed, so the chart has a point per change seen, not per day. A name search walks the `items` table from the biggest extension down until it has 30 matches, which for a rare word is the whole table (about 415,000 rows read); `/api/items` is limited per visitor (`LIMIT_API`, 60 a minute).

To try it locally: `bun run d1 <DATA_DIR> --day <day> --local` fills the local database that `bun run dev` serves from.

## Store changes (tabs of Extensions)

The New listings, Left the store and Rising tabs of `/app/items` (`?b=new|gone|rising`; `/app/store` redirects there) show three boards of the whole store from `GET /api/board?kind=new|gone|rising` ([`src/boards.ts`](../src/boards.ts), D1, cached for an hour). Each board is a table that pages, sorts by any column and filters under each column head; the database does the work, so every row of the window can be reached. The query takes `order`, `dir` (`asc` or `desc`), `page` (from 0; a page is `LIST.rows`, 25 rows, and no address can ask for more) and a filter per column as `f.<column>`: words for a name, `min..max` for a number or a day (either end can be left out, and a day can be `2026` or `2026-12`), or one value for the category. The answer gives `matched` (rows that pass the filters) and `facets` (each category with its count). The table itself is [`web/components/datatable.tsx`](../web/components/datatable.tsx), with its rules in [`web/lib/tableview.ts`](../web/lib/tableview.ts); it keeps the order, page and filters in the address.

- **New listings**: extensions that joined the store's public list in the latest scan, the last 7 or the last 30 scan days, the ones with most users first. Some were made long before they were listed, so the launch date is next to the listing day.
- **Left the store**: extensions missing from the list since a day in the window, biggest first. Only extensions the scan had read have a name to show; the count covers all of them. One the scan has read again since is not listed.
- **Rising**: an extension's latest user count against the one before it, when the latest is at most `BOARD.risingDays` (8) days old and the two are at most `BOARD.risingGap` (35) days apart. Ordered by users gained, or by growth rate among extensions that had `BOARD.rateFloor` (100) or more users. The two readings can be a day or a month apart, so the board also gives the gain a day.

## This week and Publishers

The build writes these files from the data directory:

- `data/record.json` and `data/index/payoff.json` ([`src/record.ts`](../src/record.ts)): the track record. A term is listed from the first day it was Build now or Watch; the scan checks it again once it is 7, 30 and 90 days past that day (at most 60 such terms a day), and the record keeps the leader's users at each point, counted apart for each version of the rules. The payoff table groups the entrants of today's waves by how many days after the first one they launched. The same file works out the days left on a term page: until the first launch is 45 days old. `/app/record` shows it; the MCP tool `get_record` returns it.
- `data/weekly.json` ([`src/weekly.ts`](../src/weekly.ts)): over the seven days up to the latest scan, the terms that became Build now or Watch (one line per term: the first day of the window it did, and the call, score and reasons of the latest scan that checked it, so a term can be a Skip by now), the 15 terms whose leader gained most users (terms held by a 10,000+ extension are left out), and the openings. `/app/week` shows it; the MCP tool `get_week` returns it.
- `data/devs.json` ([`src/devs.ts`](../src/devs.ts)): publishers with two or more extensions in the store. A publisher with `DEVS.bulkLaunches` (5) or more launches in `DEVS.days` (30) and a median under `DEVS.bulkMedianUsers` (20) users is marked as launching in bulk. Only the publisher's id and display name are kept. `/app/devs` lists them in the same kind of table, sorted, filtered and paged by the Worker (`GET /api/devs`), and `/app/dev?id=` shows one; the brief links each rival's publisher.

## MCP

`POST /mcp` is an MCP server over HTTP with thirteen tools: `list_days`, `get_day`, `get_term`, `get_brief`, `get_week`, `get_record`, `get_alerts`, `get_store_activity`, `find_extension`, `list_extensions`, `get_extension`, `get_other_stores` and `check_term`. On nichedawn.com it needs a personal token, made on `/app/agent` or the account page:

```sh
claude mcp add --transport http nichedawn https://nichedawn.com/mcp --header "Authorization: Bearer <token>"
```

The `/app/agent` page hands it to people: one prompt to paste into any coding agent, with the token in it (it works out which app it runs in, adds the server and calls `list_days` to prove it), the same per app by hand (Claude Code, Codex, Cursor, VS Code, Gemini CLI, Windsurf, the Claude app), things to ask, and the tools as the server lists them. `GET /agent.md` is the same guide as Markdown, for an agent given only a link. The texts live in [`src/agent.ts`](../src/agent.ts).

## Pages the build writes

These read without a login or a script, for search engines and AI answers. Each has its Chinese version under `/zh`.

- **Blog** (`/blog`): Markdown in [`docs/blog/<lang>/`](blog), named `2026-12-22-a-name.md` after the day a post is published ([`src/blog.ts`](../src/blog.ts)), with an Atom feed at `/blog/feed.xml`. A file whose name starts with `_` is a draft. Images go in `docs/blog/img/` and are written `../img/name.png`.
- **User Manual** (`/manual`, and `/app/method` in the app): Markdown in [`docs/guide/`](guide) ([`src/manual.ts`](../src/manual.ts)).
- **Terms and privacy policy** (`/legal/terms`, `/legal/privacy`): Markdown in [`docs/legal/<lang>/`](legal) ([`src/legal.ts`](../src/legal.ts)). When what the site keeps about people changes, change the policy and its `updated` day in the same pull request.
- **Track record** (`/record`, [`src/recordpage.ts`](../src/recordpage.ts)) and **weekly reports** (`/report`, [`src/report.ts`](../src/report.ts)), kept in the data repository's `reports/`.
- **Yearly report** (`/report/2026`, [`src/yearpage.ts`](../src/yearpage.ts)): its figures are in `docs/report/<year>.json`. `bun run year <a clone of the data repository>` counts them again ([`src/year.ts`](../src/year.ts)), which is only for before it is published. Only the staging site shows a report until its year is in `YEARS_OPEN` ([`src/config.ts`](../src/config.ts)).
- **`/llms.txt`** ([`src/llms.ts`](../src/llms.ts)).

## Where a feature lives

| Feature | Code | An administrator sets it at |
| --- | --- | --- |
| Launch helper (`/app/launch`): runs in the browser, sends nothing; can be filled in with `?name=&words=&term=&link=&site=` | [`src/launch.ts`](../src/launch.ts) | |
| Name check (`/app/name`): reads the scan's own lists, never a store's search | [`src/naming.ts`](../src/naming.ts) | `/app/admin/names` |
| Port gaps (`/app/ports`), both ways | [`src/portins.ts`](../src/portins.ts), [`src/portset.ts`](../src/portset.ts) | `/app/admin/ports` |
| Look-alikes of one's own extensions (`/app/mine`) | [`src/alike.ts`](../src/alike.ts) | `/app/admin/alike` |
| Few ratings for its size (extension lists) | [`src/few.ts`](../src/few.ts) | `/app/admin/few` |
| Extensions by website (`/app/sites`): goes by the sites a manifest asks for, counted once a day into D1 (`bun run sites`) | [`src/sitesmake.ts`](../src/sitesmake.ts) | `/app/admin/sites` |
