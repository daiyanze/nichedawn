<div align="center">

<img src="docs/assets/logo.svg" width="72" height="72" alt="Nichedawn logo">

# Nichedawn

**Spot new Chrome Web Store niches on day one, while the window is still open.**

A daily scan finds terms that just appeared in the store (a new AI model, a new feature, a new trend),<br>
counts the extensions already named after each one, and scores how early you still are.

![Bun](https://img.shields.io/badge/runtime-Bun-000?logo=bun&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-7.1-3178c6?logo=typescript&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20D1-f38020?logo=cloudflare&logoColor=white)
![GitHub Actions](https://img.shields.io/badge/schedule-daily%2006%3A00%20JST-2088ff?logo=githubactions&logoColor=white)
[![Release](https://img.shields.io/github/v/release/daiyanze/nichedawn?color=c2410c)](https://github.com/daiyanze/nichedawn/releases)
![License: MIT](https://img.shields.io/badge/license-MIT-c2410c)

[How it works](#how-it-works) · [Using the site](#using-the-site) · [Quick start](#quick-start) · [Self-hosting](#self-hosting) · [Configuration](#configuration) · [Roadmap](#roadmap) · [Contributing](#contributing)

</div>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/terms-map-dark.png">
    <img src="docs/screenshots/terms-map-light.png" width="860" alt="Explore in the app window: the sidebar on the left, status and score filters above the opportunity map, and the matching terms listed on the right">
  </picture>
</p>

## Why

In the Chrome Web Store, timing decides almost everything. On the WhatsApp sound-sticker wave (late 2026-11), extensions published on day 0 to 1 reached **6,000 to 30,000 users in about two weeks**; ones published 4+ days later stayed **under 110**. "Remove Google Sidebar", nine days after the feature shipped, got 4,000 users in 15 days, and later copies got 8 to 17.

A weekly look sees a wave too late. Nichedawn looks every morning and tells you which terms are still worth building for.

## Features

The landing page is at `/`; every page of the app lives under `/app`, with Today at `/app` itself. The app is at [nichedawn.com](https://nichedawn.com): most of it needs a free account, and most features have a number of uses a day (see [Accounts](#accounts)).

- **Daily new-term detection.** Diffs the whole store sitemap against yesterday's (about 400,000 extensions), reads every new listing, and finds words and phrases that suddenly cluster in fresh launches.
- **Polite by design.** Reads only the sitemap and public extension detail pages, names itself with its own User-Agent, keeps 4 requests in flight and backs off on errors. A full run takes about an hour, most of it re-reading extensions it already knows.
- **A verdict for every term.** Each term is judged **Build now**, **Watch** (look by hand) or **Skip**, with the reasons written out, plus a status, a 0–100 early score and tags. In the data files the three verdicts are stored as `GO`, `WATCH` and `SKIP`.
- **Explore** at `/app/terms`: every term of one scan, or all terms of the last 30 days. One filter bar shared by six views:
  - **Table**: sortable list, best score first; tags under each leader, and the parts of the score on hover.
  - **Opportunity map**: age against leader growth; drag a box to select, or jump to the sweet spot.
  - **Lanes**: terms grouped by lifecycle status, with today's moves marked.
  - **Theme map**: terms grouped by the product they ride on (ChatGPT, Claude, Gemini, …).
  - **More like this**: pick a term and find others that look the same at the same age.
  - **Compare**: up to three terms on one chart, day by day.
- **Today** at `/app`: the store today for the platform you build for (YouTube, ChatGPT, Shopify, …), one list at a time: extensions taking off, terms marked Build now or Watch, new terms, big extensions left open, and how each platform's recent launches did.
- **Scan log and day pages** at `/app/stats` and `/app/day/<day>`: new extensions per day, by category, and every term checked that day.
- **Instant check** at `/app/check`. Type any term and get the scan's verdict for it now: the extensions with the term in their name, how new they are and how fast they grow.
- **Term page** at `/app/term?t=<term>`. One page per term: timing, who is there, what they leave open, the words rivals use, all read off the store data. A trend chart shows one measure day by day (users of new entrants, new entrants, leader users or early score) over a band with the term's status on each scanned day, and lists the days the status changed. Term names across the site lead here.
- **Prototype prompt.** One button on every brief copies a prompt for a coding agent (Claude Code, Cursor, …) with the term, the rivals and the limits that keep a new extension reviewable.
- **Wins** at `/app/wins`. Extensions people built from a term found here, sent in by their authors and looked at by an administrator before they are shown, with their users day by day. Open to everybody.
- **Launch helper** at `/app/launch`. Where to tell people about a new extension, the rules of each place with the day they were read, and a prompt for an AI of your own that helps with the text. It runs in the browser: nothing typed there is sent, and the site calls no AI. The places are a list in [`src/launch.ts`](src/launch.ts). Open to everybody; another page can fill it in with `?name=&words=&term=&link=&site=`.
- **Name check** at `/app/name`. Type the name you want: the extensions in the Chrome and Firefox stores with the same name or one close to it, and whether it carries somebody's brand ([`src/naming.ts`](src/naming.ts)). It reads the scan's own lists, never a store's search. What counts as close and the list of brands are set on `/app/admin/names`.
- **Openings.** A term is flagged when its biggest extension left the store, has had no update for a year, or is rated under 3.5.
- **Track record** at `/app/record`. Every term the scan flagged, with its leader's users 7, 30 and 90 days later, hits and misses alike, and a table of what entrants got by how late they launched. Nothing on it is picked by hand.
- **Replay** at `/app/replay`. The term finder run on the past year from the store as it is today: what it would have found, and what became of it.
- **Port gaps** at `/app/ports`. Terms with users on Chrome that few or no Firefox add-ons cover, from a daily read of Mozilla's add-ons API; and the other way, extensions people use on Firefox that Chrome has nothing like ([`src/portins.ts`](src/portins.ts)). How many users count, how alike is alike and what is left out is set on `/app/admin/ports` ([`src/portset.ts`](src/portset.ts)).
- **Warning signs** at `/app/signals`. Big extensions that lose users, ask for new permissions, change publisher name, drop in rating, go a year without an update or are still on Manifest V2.
- **Compare extensions** at `/app/compare`. Tick two to five extensions in any list and see their users, growth, ratings, permissions and in-app purchases side by side.
- **My extensions** at `/app/mine`. Put your own extensions on a list and see every day how their users compare with the extensions launched in the same days. Below each come the new extensions of other publishers whose name and description are both close to it ([`src/alike.ts`](src/alike.ts); an administrator sets what counts at `/app/admin/alike`). `/app/mine/check` compares a listing, or a draft that is not in the store yet, with the biggest extensions of its term.
- **Following** at `/app/following`. Follow terms and extensions and see what changed for them, with a feed of your own list: calls and users, and an extension's name, summary, version and permissions. The scan checks followed terms and reads followed extensions every day.
- **This week** at `/app/week`. The last seven days on one page: new Build now and Watch terms, the leaders that grew most, the openings.
- **Extensions** at `/app/items`. Every extension on four tabs: all of them, new listings, ones that left, and ones gaining users. Look up any extension the scan has read by name, id or store address, and see its user counts over time. Extension lists show each one's icon and the day its user count was read. One with far fewer ratings than others of its size gets two bars with both figures ([`src/few.ts`](src/few.ts); an administrator sets when at `/app/admin/few`).
- **Extensions by website** at `/app/sites`. Type a website: how many extensions are made for it, who has their users, what is new there and whether the biggest is still kept up; and, once the store is read, the websites with many users and few extensions. It goes by the sites a manifest asks for, counted once a day into D1 ([`src/sitesmake.ts`](src/sitesmake.ts), `bun run sites`). An administrator sets the conditions at `/app/admin/sites`.
- **Publishers** at `/app/devs`. Who is behind the new extensions, and who launches in bulk.
- **Alerts.** An Atom feed at `/feed.xml`, plus an optional daily Slack message and e-mail, for terms that became Build now or Watch and for new openings.
- **MCP endpoint and downloads.** `/mcp` lets an AI assistant read the scan and run the instant check, with a personal token; `/app/export` lists every file (CSV and JSON) you can download.
- **Chrome extension.** Press its icon on any website and a panel slides in with the extensions made for it: the big ones that could be replaced, what is new, and who has the users. Beside an extension's store page it shows how that one moved and what it changed. It lives in [`extension/`](extension/README.md).
- **Accounts and Pro.** Log in with Google, GitHub or a code by e-mail. Pro raises the daily limits, for a day, a month or a year; the prices are on the landing page (`/#pricing`), with every limit at `/pricing`.
- **Shareable filters.** Every filter lives in the URL.
- **Works like a desktop app.** A fixed window with a rail that folds to icons and can be resized, a command palette (Cmd/Ctrl+K), keyboard shortcuts for every page, and no blank screen between pages. It can be installed as an app from Chrome, Edge or Safari; see [Using the site](#using-the-site).
- **English and 中文**, picked from the language menu in the rail and kept on the device.
- **Light and dark themes**, following the system setting.
- **Plain pages** that read without a login or a script, for search engines and AI answers: the manual at `/manual`, the track record at `/record`, the reports at `/report`: one a week (ten keywords and the totals, kept in the data repository's `reports/`) and one a year (`/report/2026`), and `/llms.txt`. Each has its Chinese version under `/zh`. The build writes them (`src/manual.ts`, `src/recordpage.ts`, `src/report.ts`, `src/yearpage.ts`). The yearly report's figures are in `docs/report/<year>.json`: `bun run year <a clone of the data repository>` counts them again ([`src/year.ts`](src/year.ts)), which is only for before it is published. Only the staging site shows a report until its year is in `YEARS_OPEN` ([`src/config.ts`](src/config.ts)).
- **User Manual** at `/app/method`: how to use each page, and how every status, score and verdict is worked out, in several pages written as Markdown in [`docs/guide/`](docs/guide), with the thresholds read from the code.
- **Blog** at `/blog`: posts written as Markdown in [`docs/blog/<lang>/`](docs/blog), named `2026-12-22-a-name.md` after the day they are published, and made into plain HTML by the build ([`src/blog.ts`](src/blog.ts)), with an Atom feed at `/blog/feed.xml`. A file whose name starts with `_` is a draft. Images go in `docs/blog/img/` and are written `../img/name.png`.
- **Terms and privacy policy** at `/legal/terms` and `/legal/privacy`: Markdown in [`docs/legal/<lang>/`](docs/legal), made into plain HTML by the build ([`src/legal.ts`](src/legal.ts)). When what the site keeps about people changes, change the policy and its `updated` day in the same pull request.
- **Two copies of every result**: committed to a data repository and written to Cloudflare D1.
- **Pluggable evidence.** An optional extra data source can add extensions to any term; with nothing plugged in, nothing changes.

<details>
<summary>More screenshots</summary>
<br>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/overview-dark.png">
  <img src="docs/screenshots/overview-light.png" width="860" alt="Today: its lists as tabs, a menu to pick a platform, and the new terms of the latest scan with the call, status and score of each">
</picture>
</details>

<p align="center"><a href="https://nichedawn.com/api/sponsor/github"><img src="https://nichedawn.com/api/sponsor/github.svg" alt="Sponsor"></a></p>

## How it works

```mermaid
flowchart LR
    A[Store sitemap<br>~400k ids] --> B[Diff with<br>yesterday's snapshot]
    B --> C[Read detail pages<br>of new extensions]
    C --> D[Find terms that<br>cluster in new launches]
    W[Watch list] --> E
    D --> E[Collect the extensions<br>named for each term]
    X[Extra data source<br>optional] -.-> E
    E --> F[Judge<br>Build now / Watch / Skip]
    F --> G[(Data repo)]
    F --> H[(Cloudflare D1)]
    G --> I[Pages rebuilt and<br>deployed to the Worker]
```

For each term the scan looks up the extensions that have its words in their name, or in a row in their one-line summary (from the sitemap names and the detail pages it has read before), reads the ones it does not know yet, and keeps them as the day's evidence. The verdict is then worked out from that evidence alone, so it can be re-run without touching the store.

### Daily schedule

| When (JST) | What | Where |
| --- | --- | --- |
| 06:00 | `bun run scan` checks the sentinels, waits for the store's new sitemap (up to an hour), runs the whole scan, then the rolling re-read; done around 07:05 | GitHub Actions, [`scan.yml`](.github/workflows/scan.yml) |
| right after | results committed to the private data repository | `daiyanze/nichedawn-data` |
| right after | the same day written to Cloudflare D1 | database `nichedawn` |
| 07:30 | every Firefox add-on read from Mozilla's API and compared with the scan's terms | GitHub Actions, [`firefox.yml`](.github/workflows/firefox.yml) |
| 08:00 | extra data taken in (if any), pages rebuilt and deployed | Worker `nichedawn`, [`deploy.yml`](.github/workflows/deploy.yml) |
| 09:30 | the Worker checks that today's results are in D1, and sends the day's alerts | cron trigger, [`src/watch.ts`](src/watch.ts), [`src/digest.ts`](src/digest.ts) |

Each workflow can also be started by hand from the Actions tab. The deploy also runs on every push to `main`; a push to `develop` goes to the [staging site](#staging). The Worker serves the pages and answers lookups; it never runs the scan.

### Health checks

The parser finds its fields by their place in the store's data, so a store redesign would not crash the scan: it would write wrong numbers. Three checks guard against that and against a store that refuses us ([`src/health.ts`](src/health.ts)):

- **Sentinels.** Before anything else the scan reads six old, well-known extensions and compares launch date, publisher and user count with what is known. Fewer than four reading as known stops the scan; nothing is saved.
- **Sitemap.** A list more than 5% shorter than the previous snapshot is a partial answer (everything missing would count as delisted). The scan stops.
- **The day.** After the results are written, `runs/<day>/health.json` lists the problems: nothing new (the store's sitemap was still the previous day's), more than 10% of the pages of one kind failed, the sitemap grew more than 5% in one step, or the store refused the re-read. The results are kept, and the last step of `scan.yml` (`bun run health`) fails the run.

A failed run is the alarm: GitHub e-mails the repository owner. Two more checks catch a scan that never ran: the daily deploy fails when today's results are missing, and the Worker's cron trigger looks for today in D1 and posts to Slack or by e-mail (the same secrets as the alerts; without them it only writes to the Worker's log).

### Backups

Every Sunday at 04:00 JST, [`backup.yml`](.github/workflows/backup.yml) exports the whole D1 database as SQL (`wrangler d1 export`) and packs the data repository's `runs/`, `catalog/` and `index/`, and puts both, gzipped, in the R2 bucket `nichedawn-backup` (`d1/<day>.sql.gz`, `data/<day>.tar.gz`). The first run makes the bucket and a rule that deletes objects after 180 days. It needs R2 enabled on the account and `CLOUDFLARE_API_TOKEN` with **Workers R2 Storage: Edit**. D1's own Time Travel covers the last 30 days on top of that. To restore: `wrangler d1 execute nichedawn --remote --file d1.sql` into an empty database.

### Verdicts

The rules in [`src/judge.ts`](src/judge.ts) ask whether people install the new extensions of a term. One is *growing* when it has the term in its name, launched in the last 120 days, has 100+ users and gained 10+ a day since. The first row that fits decides:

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

The rules have a version, `JUDGE.rule` in [`src/config.ts`](src/config.ts): raise it when a change makes other calls. It is written with every verdict (`rule` in `judged.csv` and `briefs.json`, the seventh number in `index/terms.json`; days without it are version 1), and the track record counts each version apart. Published days are never judged again. The staging deploy judges its own copy of the latest day again when that day was judged by an older version, so a change can be seen before it is live.

### The reading of every term

Next to the verdict, the scan gives every term a status, a 0–100 early score and tags ([`src/score.ts`](src/score.ts)). They are worked out for skipped terms too, so any two terms can be compared. They are in `judged.csv` and the D1 table `scores`.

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

The site explains all of this to visitors in its User Manual (`/app/method`, written in [`docs/guide/`](docs/guide), one Markdown file per page and language), with the thresholds filled in from the code at build time ([`web/lib/docvars.ts`](web/lib/docvars.ts)). Only the theme of a term is still worked out in the browser ([`web/lib/model.ts`](web/lib/model.ts)).

## Using the site

### Keyboard

| Keys | What they do |
| --- | --- |
| Cmd/Ctrl+K | command palette: every page, the theme, the other language and every checked term; anything typed can go to Check an idea or the extension search |
| `g` then a letter | go to a page (the letters show beside the rail's rows while `g` waits) |
| `/` | focus the page's search box, or open the palette where there is none |
| `j` / `k`, then Enter or `o` | walk the rows of the page's first table and open one |
| Cmd/Ctrl+B | fold or unfold the rail |
| ← / → on a date pill | the scan before or after |

The rail's edge can be dragged (200 to 360 px, double-click to reset). Its width and whether it is folded are kept on the device. Back returns to where you were on the page.

### Install as an app

The site has a web app manifest, so Chrome and Edge can install it as a desktop app. **Install app**, the download icon beside Search in the rail (or in the command palette), opens the browser's own install box where there is one, and otherwise shows the steps for Chrome, Edge, Safari on a Mac, iPhone and iPad. Installed in Chrome or Edge, the app draws its own title bar. There is no service worker, so the app needs the network like the site does.

On a copy with a password (see [Secrets](#secrets)), the manifest, the app icons and `robots.txt` are the only files served without it, because a browser fetches them without credentials when installing.

## Quick start

Requires [Bun](https://bun.sh) 1.x. Wrangler comes with the dev dependencies.

```sh
bun install

# scan one day; results go to DATA_DIR (default ./data)
bun run scan [DATA_DIR] [--day YYYY-MM-DD]

# build the Worker into dist/ and the pages + data into public/
DATA_DIR=data bun run build

# serve locally at http://localhost:8787
bun run dev

# work on the pages: changes show as you save, at http://localhost:3000/app (data from public/, the rest from SITE, default the server above)
bun run dev:web

# copy a day into D1 (--local for the local database; remote needs Cloudflare credentials)
bun run d1 [DATA_DIR] [--day YYYY-MM-DD] [--local]

# pull the optional extra data for a day out of D1, then judge the day again (no store requests)
bun run extra [DATA_DIR] [--day YYYY-MM-DD] [--local]
bun run judge [DATA_DIR] [--day YYYY-MM-DD]

# give days judged before 2026-12-19 the status, early score and tags (verdicts are not judged again)
bun run rescore data

# exit 1 when a day's scan is missing or had problems (see Health checks)
bun run health [DATA_DIR] [--day YYYY-MM-DD]
```

### Backfill: read the whole store once

The daily scan only reads extensions that are new or that match a term, so it knows the launch date and full name of a small part of the store. The backfill reads the detail page of every extension once, on your own machine:

```sh
# read every extension into ./backfill (about 415,000 pages, 4 at a time; roughly half a day)
bun run backfill [OUT_DIR] [--limit N] [--connections N]

# copy the result into the data repository's checkout and into D1
bun run backfill:import [OUT_DIR] [DATA_DIR] [--local] [--no-d1] [--no-data]
```

`backfill` can be stopped with Ctrl-C and run again: it goes on where it stopped, and tries failed pages again. Each page read is one line in `OUT_DIR/items.jsonl`; ids the store no longer shows go to `OUT_DIR/gone.txt`. It stops by itself after 40 failed pages in a row. `backfill:import` writes `DATA_DIR/backfill/items-<a..p>.csv` (commit and push the data repository yourself) and fills the D1 tables `items` and `users`; it needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` unless `--local` or `--no-d1` is given. Both keep the newer reading of an extension, so importing twice is safe.

After the backfill, the daily scan keeps the store-wide data current by itself: once the day's results are written it reads again, in tiers by age, every extension launched in the last 30 days, a third of those launched in the last 90 days, and a fourteenth of the rest (`REFRESH.first`), chosen from the id so no ledger is needed; the youngest come first. With the whole store's launch dates in the catalog that is about 80,000 pages a day, roughly 55 minutes at the scan's pace. An administrator turns this off or sets other ages, intervals and a daily maximum at `/app/admin/reread` ([`src/rereadset.ts`](src/rereadset.ts)); the scan takes them from the accounts database before it starts, and every text of the site that names a day count comes from the same settings ([`src/reread.ts`](src/reread.ts)). It is bounded (the daily maximum, `REFRESH.maxMinutes`, two tries a page, and it stops when a batch mostly fails), so it cannot cost the day its results.

To preview with real data, clone the data repository and point `DATA_DIR` at it.

### Tests

```sh
bun test            # everything: the scan, the Worker, the pages' models, lean and the extension
bun run typecheck   # server, web, lean and extension code
```

CI ([`ci.yml`](.github/workflows/ci.yml)) runs the typecheck, the tests (lean's DOM tests once more in a real Chrome) and the builds of the site, the status page and the extension on every pull request and on `main`.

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
├── docs/                 the User Manual, blog posts and legal pages, as Markdown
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
└── .github/workflows/    scan, firefox, deploy, staging, backup, status, extension, release, ci; by hand: replay, rescore, icons, backfill-d1
```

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

The build also writes `data/index/history.json` (term, then day, then status and early score) from each day's `judged.csv`; the term page's status band reads one term of it through `/api/term`; it also writes `latest.csv` (every term as of its latest scan). None of these, nor `briefs.json`, `judged.csv` and `index/terms.json`, is handed out whole: the Worker filters and sorts them and gives a page at a time ([`src/termlist.ts`](src/termlist.ts)), and counts how many different terms one person is shown in a day ([`src/seen.ts`](src/seen.ts)).

D1 tables: `days`, `judged`, `scores` (status, early score and tags of each term), `report`, `new_items`, `entrants`, `gaps`, `extra_items` for the extra data source, `items` (one row per extension: filled by the backfill, then kept current by each day's new extensions and re-reads), `items_gone` (ids that left the store, with the day), `users` (an extension's user count, one row each time it changed), `icons` (the address of an extension's icon on Google's image server; the picture itself is never stored), `details`, `changes` and `ratings` (the rest of an extension's page, and how it moved: name, summary, permissions, version, publisher), `tallies` and `places` (the store counted once after each day's import, so that pages do not walk all of `items`: D1 bills rows read), `name_terms` (how many extension names carry each term, counted after the import), `store_items` and `term_stores` (Firefox add-ons, and what Firefox has under each term), `removed` (see [Removal requests](#removal-requests)) and `runs` (each run of the workflows). Accounts have a database of their own (see [Accounts](#accounts)).

### Extra data source

Anything that knows which extensions belong to a term can add them. Write rows to the D1 table `extra_items(day, term, source, items)`, or drop `extra/<day>.json` into the data directory. The deploy job pulls the day's rows into that file with `bun run extra`, re-judges with `bun run judge` and republishes; an extension listed both ways counts once. With no rows, nothing happens. Details are at the top of [`src/extra.ts`](src/extra.ts).

### Instant check

`GET /api/check?term=<term>` judges any term with the rules of the daily scan, and the `/app/check` page shows the answer. The build writes the store's name list (every id with the words of its name, from the latest snapshot and the catalog) to `/data/names/`; the Worker finds the extensions with every word of the term in their name (the newest `SCAN.matchCap`, 60), takes the scan's reading from the catalog when it is recent enough (3 days for an extension launched in the last 30 days, 35 days for any other, which the rolling re-read keeps), and reads the store page of the rest itself, at most `CHECK.maxLive` (15) pages per check, 4 at a time, as `USER_AGENT`. If the store answers 429 or 503, or a page with no data (a block or captcha page), it stops reading, answers from the catalog, and reads no store pages for `CHECK.busyMinutes` (30) in that Cloudflare location; the page says so. An answer is cached for a day per term, or for an hour when it is a first look or the store was throttling. Set the Worker variable `LIVE_CHECK` to `off` to answer from the catalog only. `/api/check` has its own per-visitor limit (`LIMIT_CHECK`, 10 a minute). All people together read at most `caps.live` store pages a day; after that an answer comes from the catalog and carries `capped: true`.

The data as a whole is not handed out. Every extension in an answer of the lists, searches, extension pages and the MCP tools counts as a row, and one person gets so many rows a day, and so many in 30 days, whatever they pay (`capsOf` in [`src/rules.ts`](src/rules.ts), set on `/app/admin/limits`); free accounts behind one connection also share a number. Files under `/data/` that no page needs, the name list among them, answer 404 (`internal` in [`src/features.ts`](src/features.ts)): a new file is closed until it is named there. Downloads belong to no account since migration 0025; the links to files show only while they are open to the reader.

Every list goes out a page at a time ([`src/lists.ts`](src/lists.ts), [`src/boards.ts`](src/boards.ts), [`src/termlist.ts`](src/termlist.ts)): the Worker filters, sorts and cuts it, and a page is `LIST.rows` (25) rows on the site and for AI apps alike. In the extension lists, the keyword lists, publishers, port gaps and warning signs every page asked for is one use of the day, also another order or filter; a browser keeps a page for an hour, so going back to it asks for nothing. Once the day's uses are used up a page takes credits, and with them a free account goes on past its own rows and terms of the day, to the numbers of Pro (`within` in [`src/index.ts`](src/index.ts)).

### Term brief and prototype prompt

`report` writes `runs/<day>/briefs.json`, one brief per checked term ([`src/brief.ts`](src/brief.ts)): the product the term is about, days since the first entrant and days left before it is too old for Build now, the five biggest extensions with users, age, rating, last update and publisher, the leader's visible weak points, and the words rivals put next to the term. `/app/term?t=` shows it; for a term no scan has checked, the page falls back to the instant check. Nothing calls a language model: the brief says what the store shows, not what reviews say.

The prototype prompt is the same data in a fixed template, with the limits spelled out (Manifest V3, fewest permissions, no data leaves the browser) and an empty "what makes mine different" section to fill in before running it. The MCP tool `get_brief` returns the brief and the prompt.

### Wins

People send in what they built at `/app/wins/new` with a login; an administrator shows or declines it at `/app/admin/wins` ([`src/wins.ts`](src/wins.ts), table `wins` of the accounts database). The page keeps apart what the store says (launch day, users), what the scan says (the day the term was first checked, its call before the launch) and what the author says. `bun run followed` gives the scan the ids that are shown: it reads them every day and keeps their users in `runs/<day>/wins.json`, which `bun run d1` puts into `users`.

### Openings

Three signals, written to `runs/<day>/gaps.json` and shown on the day page:

- **Delisted**: an extension with `GAP.minUsers` (1,000) or more users left the store since the previous snapshot. Only extensions the scan has read before can be reported, so coverage grows with the catalog.
- **Stale leader**: the biggest extension of a term has `GAP.minUsers` or more users and no update for `GAP.staleDays` (365).
- **Low-rated leader**: the biggest extension of a term has `GAP.minUsers` or more users and a rating under `GAP.lowRating` (3.5) from at least `GAP.minRatings` (10) ratings.

### Extensions

`/app/items` lists every extension the scan has read as one table, the biggest first: every column sorts, and the boxes under the column names filter it (words of a name, a range of users, rating or ratings, a category, ranges of the launch, update and missing-since days). The view lives in the address, so a filtered list can be shared. It is the fourth board of [`src/boards.ts`](src/boards.ts) (`GET /api/board?kind=all`, and the MCP tool `list_extensions`). The box above the table finds extensions by the words of their name, by id or by store address, and `/app/item?id=` shows one: its listing facts, the user counts kept for it as a chart and a table, the change over a week and a month, whether it left the store, and the publisher's other extensions. The Worker answers both pages from D1 ([`src/items.ts`](src/items.ts): `GET /api/items?q=` and `GET /api/item?id=`, each cached for an hour); `wrangler.jsonc` binds the database by name.

The scan does not read every extension every day. One launched in the last 30 days is read every day, one launched in the last 90 days about every 3 days, any other about every 14 (until an administrator sets others), and a count is kept only when it changed, so the chart has a point per change seen, not per day. A name search walks the `items` table from the biggest extension down until it has 30 matches, which for a rare word is the whole table (about 415,000 rows read); `/api/items` is limited per visitor (`LIMIT_API`, 60 a minute).

To try it locally: `bun run d1 <DATA_DIR> --day <day> --local` fills the local database that `bun run dev` serves from.

### Store changes (tabs of Extensions)

The New listings, Left the store and Rising tabs of `/app/items` (`?b=new|gone|rising`; `/app/store` redirects there) show three boards of the whole store from `GET /api/board?kind=new|gone|rising` ([`src/boards.ts`](src/boards.ts), D1, cached for an hour). Each board is a table that pages, sorts by any column and filters under each column head; the database does the work, so every row of the window can be reached. The query takes `order`, `dir` (`asc` or `desc`), `page` (from 0; a page is `LIST.rows`, 25 rows, and no address can ask for more) and a filter per column as `f.<column>`: words for a name, `min..max` for a number or a day (either end can be left out, and a day can be `2026` or `2026-12`), or one value for the category. The answer gives `matched` (rows that pass the filters) and `facets` (each category with its count). The table itself is [`web/components/datatable.tsx`](web/components/datatable.tsx), with its rules in [`web/lib/tableview.ts`](web/lib/tableview.ts); it keeps the order, page and filters in the address.

- **New listings**: extensions that joined the store's public list in the latest scan, the last 7 or the last 30 scan days, the ones with most users first. Some were made long before they were listed, so the launch date is next to the listing day.
- **Left the store**: extensions missing from the list since a day in the window, biggest first. Only extensions the scan had read have a name to show; the count covers all of them. One the scan has read again since is not listed.
- **Rising**: an extension's latest user count against the one before it, when the latest is at most `BOARD.risingDays` (8) days old and the two are at most `BOARD.risingGap` (35) days apart. Ordered by users gained, or by growth rate among extensions that had `BOARD.rateFloor` (100) or more users. The two readings can be a day or a month apart, so the board also gives the gain a day.

### This week and Publishers

The build writes these files from the data directory:

- `data/record.json` and `data/index/payoff.json` ([`src/record.ts`](src/record.ts)): the track record. A term is listed from the first day it was Build now or Watch; the scan checks it again once it is 7, 30 and 90 days past that day (at most 60 such terms a day), and the record keeps the leader's users at each point, counted apart for each version of the rules. The payoff table groups the entrants of today's waves by how many days after the first one they launched. The same file works out the days left on a term page: until the first launch is 45 days old. `/app/record` shows it; the MCP tool `get_record` returns it.
- `data/weekly.json` ([`src/weekly.ts`](src/weekly.ts)): over the seven days up to the latest scan, the terms that became Build now or Watch (one line per term), the 15 terms whose leader gained most users (terms held by a 10,000+ extension are left out), and the openings. `/app/week` shows it; the MCP tool `get_week` returns it.
- `data/devs.json` ([`src/devs.ts`](src/devs.ts)): publishers with two or more extensions in the store. A publisher with `DEVS.bulkLaunches` (5) or more launches in `DEVS.days` (30) and a median under `DEVS.bulkMedianUsers` (20) users is marked as launching in bulk. Only the publisher's id and display name are kept. `/app/devs` lists them in the same kind of table, sorted, filtered and paged by the Worker (`GET /api/devs`), and `/app/dev?id=` shows one; the brief links each rival's publisher.

### Alerts

An alert is a term that became Build now or Watch (or went from Watch to Build now), or a new opening, compared with the day before.

- **Feed**: `/feed.xml` (Atom, last 30 days). Where the site asks for a login, the address carries a read-only key, made on the account page.
- **Slack**: set the secret `SLACK_WEBHOOK_URL` to an incoming webhook.
- **E-mail**: set `ALERT_EMAIL_TO` (comma-separated); mail goes through [Cloudflare Email Service](https://developers.cloudflare.com/email-service/). Set up the sender domain once in the Cloudflare dashboard (Email Sending, Onboard Domain). The sender is `FROM` in [`src/mail.ts`](src/mail.ts). The templates are there too; `bun run mails` writes each one to a folder to look at.

The Worker sends both once a day at 09:30 JST ([`src/digest.ts`](src/digest.ts)). A button on the admin's monitoring page sends a test mail and says what is missing when it cannot.

### Scheduled mail

Somebody with an account can turn on a mail that tells every few days what changed since the last one for the terms and extensions they follow ([`src/weeklymail.ts`](src/weeklymail.ts)). Without a change there is none. Every how many days (7 until changed), on which day and at what hour is set at `/app/admin/mail?tab=weekly`; each person is told from where their last mail ended, so a change of plan leaves no day out, and who turned it on at a longer interval keeps that. It is the feature `weekly` of the main switches and begins stopped. Three things have to be there before any goes out, and the same page says which are missing:

- the feature is started at `/app/admin/features`;
- the sender's name and postal address, typed in on that page: Japanese law wants them in each mail, and they are kept in the settings, not in this repository;
- the secret `RESEND_KEY` in the environment `production`: this mail goes through [Resend](https://resend.com), from the domain of `WEEKLY.from` in [`src/config.ts`](src/config.ts), because Cloudflare Email Service takes transactional mail only.

The same page sends a sample to the administrator who presses the button. With the key it goes through Resend, which tries the key and the domain before anybody else gets a mail; without one, as always on staging, it goes through Cloudflare. Staging has no cron trigger, so there the page has one more button: it sends the scheduled mail itself at once, by the same code, to administrators only.

### MCP

`POST /mcp` is an MCP server over HTTP with thirteen tools: `list_days`, `get_day`, `get_term`, `get_brief`, `get_week`, `get_record`, `get_alerts`, `get_store_activity`, `find_extension`, `list_extensions`, `get_extension`, `get_other_stores` and `check_term`. On nichedawn.com it needs a personal token, made on `/app/agent` or the account page:

```sh
claude mcp add --transport http nichedawn https://nichedawn.com/mcp --header "Authorization: Bearer <token>"
```

The `/app/agent` page hands it to people: one prompt to paste into any coding agent, with the token in it (it works out which app it runs in, adds the server and calls `list_days` to prove it), the same per app by hand (Claude Code, Codex, Cursor, VS Code, Gemini CLI, Windsurf, the Claude app), things to ask, and the tools as the server lists them. `GET /agent.md` is the same guide as Markdown, for an agent given only a link. The texts live in [`src/agent.ts`](src/agent.ts).

## Configuration

Everything tunable lives in [`src/config.ts`](src/config.ts).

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

Besides the uses a day (see [Accounts](#accounts)), requests are limited per visitor by the `ratelimits` bindings in [`wrangler.jsonc`](wrangler.jsonc): 10 instant checks a minute, 60 requests a minute for the extension lookups, the boards and MCP together, 120 term and extension pages, and 20 tries at logging in ([`src/limit.ts`](src/limit.ts)). Over the limit the Worker answers 429. The counts are per Cloudflare location, so they are approximate.

### Accounts

People log in with Google, GitHub or a six-digit code by e-mail ([`src/auth.ts`](src/auth.ts), on [Better Auth](https://www.better-auth.com)); there are no passwords. Accounts live in their own D1 database, `nichedawn-accounts`; `bun run accounts` makes it and runs the files of `migrations/accounts` it has not run yet, and the deploy does that first. The weekly backup leaves it out: D1's Time Travel can put back any minute of the last 30 days.

The variable `LOGIN` in `wrangler.jsonc` turns accounts on: `off` (none, the site is open), `try` or `on`. Which features run at all is set on `/app/admin/features` ([`src/switches.ts`](src/switches.ts)). Who may use what is then set by an administrator on `/app/admin/limits` ([`src/rules.ts`](src/rules.ts)), without a deploy: for each feature ([`src/features.ts`](src/features.ts)) no limit, a number of uses a day, or closed, once for people without a login and once for those with one. The settings are only counted against until they are put in force there. Before anything is saved, `try` stops nobody and `on` asks for a login for all data. [`src/gate.ts`](src/gate.ts) lists what stays open to everyone whatever is set; an address that neither file knows needs a login. A day is a UTC day, and people without a login are counted by a fingerprint of their network address that changes every day.

Each feature also has a main switch there. A stopped one is gone for everybody, administrators included: its addresses answer 403 or 404, its MCP tools are not listed, and no page speaks of it; its numbers wait for when it runs again. [`src/switches.ts`](src/switches.ts) says how. A sentence about a feature in the landing page, the manual, `web/index.html` or `llms.txt` stands between `<!--on ports-->` and `<!--/on-->`, one in the app in `<On f="ports">`; links need nothing, dead ones are taken out. A new feature gets its words in [`web/lib/touches.ts`](web/lib/touches.ts), which tells the administrator what stopping it takes away.

What a person follows is kept with their account ([`src/follows.ts`](src/follows.ts)). Before each scan `bun run followed` reads the followed terms, each once and without whose they are, into `.wrangler/followed.json`, outside the data folder; the scan checks up to `SCAN.maxFollowed` of them a day besides its own, and only those at least one extension uses, because its results are public.

The addresses in the secret `ADMIN_EMAILS` are administrators once they log in; a change to the list counts from the next deploy. They get the admin pages at `/app/admin` ([`src/admin.ts`](src/admin.ts)); the right is read from the database on every request, and each change they make is written to the table `admin_log`. The data pipeline page reads the table `runs` of the scan's database: the last step of the scan, Firefox, deploy and backup workflows writes down when it ran, how long each step took and what it found ([`scripts/ran.ts`](scripts/ran.ts)). The monitoring page reads the Worker's own counts of requests, errors, limited requests, database queries and mails, by the hour and without who asked ([`src/traffic.ts`](src/traffic.ts)); once a day the same counts can raise an alarm over the channels below ([`src/alarm.ts`](src/alarm.ts)). The usage page shows how often each feature and MCP tool was used, from Workers Analytics Engine ([`src/usage.ts`](src/usage.ts)); for people who are logged in the accounts database also keeps how often a day they used each feature, never what they looked up, and the page of a person shows it. Turn Analytics Engine on once in the Cloudflare dashboard before the first deploy, or take its two bindings out of `wrangler.jsonc`: the site works without them.

- A way to log in is offered once its keys are there. Codes by e-mail need no key, only the sender domain set up in Cloudflare (see [Alerts](#alerts)). Callback addresses for the OAuth apps: `<site>/api/auth/callback/google` and `<site>/api/auth/callback/github`.
- The extension and MCP clients send a personal token (`Authorization: Bearer nd_…`), feed readers use an address with a read-only key (`/feed.xml?k=ndf_…`). Both are made on the account page.

### Pro

Pro raises the daily limits and takes the sponsors off the page. It is sold in two ways, each opened and priced by an administrator at `/app/admin/pro`: in US dollars by card, as a monthly or yearly subscription or a single day ([`src/prosub.ts`](src/prosub.ts)), and in yuan with Alipay or WeChat Pay, for a day, 30 days or a year, which does not renew itself ([`src/pro.ts`](src/pro.ts)). Each length can be taken off sale there too: the pricing table has a column for a free account and one for each length that is sold. Payment runs on Stripe's pages; Stripe reports it to `/api/stripe`. Until one of the ways is opened there is no `/pricing` page and nothing on the site mentions Pro. Until there are test keys the staging site sells nothing, but still shows the prices to look at: what is open at its `/app/admin/pro`, or both ways while neither is.

Credits ([`src/credits.ts`](src/credits.ts)) are sold both ways too, but only administrators see them until one of them opens credits to everybody at `/app/admin/pro`. Then they are in the prices and the legal pages, beside single days of Pro where those are sold too: a line there that begins with `<!--day-->` or `<!--credits-->` is for while that is sold, with `<!--no-day-->` or `<!--no-credits-->` for while it is not ([`src/legal.ts`](src/legal.ts)). On the staging site they are open from the start. They are spent on their own when a day's uses of a feature are used up: 3 for an instant check or a listing check, 10 for a file, 1 for anything else, none for the feed, until an administrator sets other numbers at `/app/admin/pro`. One statement takes what a use costs or nothing, and a use without an answer gives it back. They are gone 180 days after they were paid, or the 30 to 180 days set on that page: Japan's Payment Services Act has rules for prepaid value that lasts longer than six months. Each order keeps the days it was made with, so a new number is only for credits bought after it. Administrators have no limits and so never spend any, until they turn on real charges for their own account on that page: then it is counted, charged and stopped like any other, on the site, with a token and in AI apps, while the admin pages stay open. A bar on every page says that it is on, sets the day's uses back to 0 and turns it off (`unlimited` in [`src/rules.ts`](src/rules.ts)). Whoever has a single day of Pro can still start it once they are off sale.

### Removal requests

A publisher asks for a correction or a removal with the form at `/app/removal` ([`src/requests.ts`](src/requests.ts)). A mail asks them to confirm the address, whoever runs the site is told over the channels below, and an administrator answers at `/app/admin/requests`. The form is open while `LOGIN` is not `off` and `ADMIN_EMAILS` is set, because nobody could see the requests otherwise; until then the page points to GitHub.

Removing an extension writes it to the table `removed` of the scan's database and deletes its rows there ([`src/removed.ts`](src/removed.ts)); they are kept for 30 days so that it can be put back. Before each scan and deploy, `bun run removed` writes that list to `removed.json` in the data folder and takes the extensions out of the files there; the scan then leaves them out wherever it reads the store. The history of the data repository still has the older files.

### Sponsors

A sponsor stands for 30 days in the first row of the tables on Extensions, at the foot of the sidebar, under blog posts, or in this README. Somebody applies at `/app/sponsor/apply` (what it is and costs is on `/app/sponsor`), an administrator answers at `/app/admin/sponsors`, and the sponsor follows it on `/app/sponsor/mine` ([`src/sponsors.ts`](src/sponsors.ts), [`src/places.ts`](src/places.ts), the mails in [`src/sponsormail.ts`](src/sponsormail.ts)). Payment is by hand: the administrator makes a payment link in Stripe for each one and marks it as paid; from then on it goes up and comes down by its dates.

Until an administrator opens it under "Places and prices" there, the pages, the addresses under `/api/sponsor` and every sponsor on the site are for administrators only. Prices, and whether a place is open or paused, are set in the same place, without a deploy. Whoever pays for Nichedawn sees no sponsor: `paysUs()` in `src/sponsors.ts` is the one place that decides it. Views and clicks are counted by the day and place in the accounts database, without who it was.

The place on this page is above "How it works". The picture and the link there never change: `/api/sponsor/github.svg` draws the sponsor of the day, or nothing, and `/api/sponsor/github` leads to them.

### New versions and open tabs

Open tabs move to a new version by themselves. Every open page keeps a WebSocket to `/api/live`, held by a Durable Object that sleeps in between ([`src/updates.ts`](src/updates.ts)); the first request the new Worker answers wakes it, and it sends the new version to every page. The next link clicked then loads the new version, and a tab in the background for a minute loads its page again when that loses nothing typed and costs none of the day's uses ([`web/lib/update.ts`](web/lib/update.ts)). The page being read is never reloaded. The version is a fingerprint of the app's code and style, so the daily deploy of new data alone changes nothing.

### Status page

The status page is a Worker of its own, `nichedawn-status` ([`src/status`](src/status), [`status.jsonc`](status.jsonc)), with its own D1 database, so a broken deploy of the site does not take it down too. Every minute it asks the site as a visitor would: the pages, `/api/health` (do the two databases answer, and which day of data is shown) and `/mcp`. A part counts as down after two failed checks in a row, each asked twice. Late data is shown, but not counted as time down. The page has the last 90 days of each part, the incidents and an Atom feed (`/feed.xml`), in English and Chinese (`/zh`).

[`status.yml`](.github/workflows/status.yml) uploads it when its files change; `bun run status:deploy` does the same by hand and makes the database the first time. For an address on your own domain, add it to the Worker under Settings, Domains & Routes, and change it in `STATUS_PAGE` ([`src/home.ts`](src/home.ts), where the site's `/status` leads), `STATUS_LINK` ([`web/lib/twins.ts`](web/lib/twins.ts)) and the two footers.

### Staging

The branch `develop` has a site of its own, the Worker `nichedawn-staging` ([`staging.jsonc`](staging.jsonc)), to try changes before they go live. [`staging.yml`](.github/workflows/staging.yml) uploads it on every push to `develop`.

1. Branch from `develop` and open the pull request against `develop`. Merged, it is on the staging site a few minutes later.
2. To go live, copy `develop` to a branch `go-live` (`git push origin origin/develop:refs/heads/go-live`), open a pull request from it to `main` and merge that with a merge commit. The copy is there because GitHub deletes a merged branch, which must not be `develop`; squashing would make the two branches disagree about what is already in.
3. An urgent fix can go straight to `main`. Merge `main` back into `develop` afterwards.

What it shares with the real site is the code and the data repository, which it only reads. The rest is its own:

- **Databases.** `nichedawn-staging` starts as a copy of the weekly backup, or of the data repository when there is none, and gets the days it lacks with each upload ([`scripts/staging.ts`](scripts/staging.ts)). Run the workflow by hand with `reseed` to fill it anew. `nichedawn-accounts-staging` starts without anybody's account, and new migrations run there first. What is set on the admin pages (limits, prices) is copied from the real site once and can then be changed there; `reseed` copies it again.
- **Logging in.** A code by e-mail works at once. Google and GitHub need OAuth apps of their own (in the environment `staging`, see [Secrets](#secrets)), so the real site's keys stay off it.
- **Its counts.** The usage page counts in a dataset of its own, `nichedawn_usage_staging`, and the visitors page shows the visits to `staging.nichedawn.com` only, as the real site's shows only its own.
- **Its look.** The top right corner of every page is violet with STG on it, `[STG]` before the tab's title and a violet icon ([`src/mark.ts`](src/mark.ts)); the icons in `web/icons-staging` take the place of those of the same name in `web/icons`.
- **Who gets in.** Whoever the Cloudflare Access application in front of `staging.nichedawn.com` lets in; there is no password. The Worker checks the signature of Access itself, with `ACCESS_TEAM` and `ACCESS_AUD` in `staging.jsonc`, so its `workers.dev` address is closed, and so is everything while those two are empty. Only `/api/stripe` and `/api/health` answer there without it.
- **What it cannot do** ([`src/staging.ts`](src/staging.ts)). Mail goes to `ADMIN_EMAILS` and `ALERT_EMAIL_TO` only, with "[staging]" before the subject. A Stripe key that is not a test key is ignored. There are no daily jobs.

It has no scan of its own, so between uploads its newest day stands still. MCP clients, feed readers and the extension cannot pass Access: try those with `bun run dev`.

### Secrets

They are needed only to run the scheduled scan and deploy in your own fork. The real site and staging have a GitHub environment each, `production` and `staging`: the same names there, with values of their own. What both use, and what belongs to no site, is a secret of the repository.

**In both environments** (**Settings → Environments**, then the environment):

| Name | Needed for |
| --- | --- |
| `LOGIN_GOOGLE_ID`, `LOGIN_GOOGLE_SECRET`, `LOGIN_GITHUB_ID`, `LOGIN_GITHUB_SECRET` (optional) | logging in with Google and GitHub (see [Accounts](#accounts)): an OAuth app for each site, staging's with the callback addresses `https://staging.nichedawn.com/api/auth/callback/google` and `…/callback/github` |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` (optional) | taking payments for Pro (see [Pro](#pro)); without them nobody can buy it. On staging the test keys of a Stripe sandbox, whose webhook goes to `/api/stripe` at the `workers.dev` address |
| `ANALYTICS_TOKEN` (optional) | a Cloudflare API token with Account Analytics Read and nothing else: the visitors page of the admin then shows the visits Cloudflare Web Analytics counted for that site's own address ([`src/visits.ts`](src/visits.ts)) |

Never set one of these for the whole repository as well: a name the environment `staging` lacks would come from there, with the real site's value. [`staging.yml`](.github/workflows/staging.yml) then leaves it out and warns.

**In the environment `production` only:**

| Name | Needed for |
| --- | --- |
| `RUN_JOBS_TOKEN` (optional) | a fine-grained GitHub token for this repository with Actions read and write: the admin pages can then start a scan, the Firefox comparison, a site update or a backup |
| `RESEND_KEY` (optional) | sending the scheduled mail (see [Scheduled mail](#scheduled-mail)) |
| `SLACK_WEBHOOK_URL` (optional) | daily alerts to Slack |
| `VIEW_PASSWORD` + variable `KEEP_PASSWORD=true` (optional) | keeps a copy private: every page and answer then needs the password (HTTP Basic with any user name, or `Authorization: Bearer <password>`). Without `KEEP_PASSWORD` the deploy removes any password and anybody can open the site |

**For the repository** (**Settings → Secrets and variables → Actions**):

| Name | Needed for |
| --- | --- |
| `DATA_REPO_TOKEN` | fine-grained token with Contents read/write on the data repository only; the scan fails without it |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | Workers Scripts Edit and D1 Edit (plus Workers R2 Storage Edit for the weekly backup); without them D1 and deploy are skipped |
| `ADMIN_EMAILS` (optional) | who becomes an administrator, separated by commas |
| `ALERT_EMAIL_TO` (optional) | daily alerts by e-mail (see [Alerts](#alerts)) |
| `CWS_KEY`, variables `CWS_ITEM` and `CWS_PUBLISHER` (optional) | sending new versions of the extension to the Chrome Web Store ([how](extension/README.md#publish-a-new-version)) |
| `DATA_REPO` (variable, optional) | the data repository as `owner/name` (default `daiyanze/nichedawn-data`) |

## Roadmap

What is done is in the [changelog](CHANGELOG.md). Not yet:

- [ ] Theme clustering beyond the product list
- [ ] Self-serve e-mail subscriptions
- [ ] The extension in the Chrome Web Store

## Self-hosting

You can run your own copy on a free GitHub account and a Cloudflare account with Workers and D1. The site's own address and the project's name are written into the code (`HOME` in [`src/home.ts`](src/home.ts), `FROM` in [`src/mail.ts`](src/mail.ts)): change them to yours.

1. **Fork** this repository, set `USER_AGENT` in `src/config.ts` to name your fork, and create an empty **data repository** for the results.
2. **Add the secrets** listed under [Secrets](#secrets). Set the `DATA_REPO` variable to your data repository as `owner/name`.
3. **Run the scan** once from the Actions tab (`scan`), then `deploy`. From then on both run every morning.
4. Open the Worker URL. Who may see what is up to `LOGIN` and the admin pages (see [Accounts](#accounts)), or one password for everything with `KEEP_PASSWORD` (see [Secrets](#secrets)).

The D1 databases are created on the first runs, `nichedawn` by the scan and `nichedawn-accounts` by the deploy. The first scan only records a baseline snapshot; new extensions and terms show from the second day on.

Please scan politely: keep the defaults in `SCAN`, run at most once a day, keep to the sitemap and detail pages, and respect the store's terms and `robots.txt`.

## Contributing

Issues and pull requests are welcome.

- Open an issue first for anything bigger than a small fix, so we can agree on the approach.
- Keep pull requests focused; run `bun run typecheck && bun test && bun run build` before pushing (CI runs the same).
- Rule changes in `src/judge.ts` or `web/lib/model.ts` need a test in `test/` and a sentence on the store evidence behind them.
- Do not commit scan data or secrets.

## Releases

Every merge to `main` goes live by itself (day to day, changes gather on `develop` first, see [Staging](#staging)); a version marks what has gathered since the last one, on the [Releases page](https://github.com/daiyanze/nichedawn/releases). [`CHANGELOG.md`](CHANGELOG.md) has the same text.

1. `bun run release minor` (or `patch`, `major`) on a new branch from `develop` raises the number in `package.json` and drafts the version's part of `CHANGELOG.md` from the commits since the last tag.
2. Rewrite the draft for the people who use the site: what they can do now or what works again, a line each, grouped. Leave out admin pages and inner work. The tests fail until the draft line is gone.
3. Merge the pull request, then `develop` into `main`. Once that deploy has succeeded, [`release.yml`](.github/workflows/release.yml) tags the commit and publishes the release.

| Part | Goes up when |
| --- | --- |
| major | something others built on stops working: an MCP tool, a feed, a data file or a setting of a self-hosted copy is removed or changes its meaning |
| minor | people can do something new |
| patch | only fixes |

The Chrome extension has its own number in [`extension/manifest.json`](extension/manifest.json), which goes up when it is sent to the store ([how](extension/README.md#publish-a-new-version)). Its package is attached to the newest release.

## License

[MIT](LICENSE) © 2026 Nichedawn
