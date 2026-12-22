---
title: Alerts, data and agents
group: Use the site
description: Follow the scan without opening the site, download everything, or hand it to an AI agent
---
# Alerts, data and agents

## Following

Press **Follow** on a term's page or an extension's page, or type a term on [Following](/following). That page shows what changed for each of them in the last 30 days: a new call, more or fewer new extensions, a leader that grows, an extension that gains users or leaves the store.

The box on Following offers terms the scan already has readings of: some worth a look when it is empty, and the ones that match as you type. While you follow fewer than five terms, the page also shows four worth a look, each with the users of its biggest new extension; the star follows one. Any other term can be followed too, in letters and digits, up to six words.

- **Without an account** the list is kept in this browser only. Another browser or device starts empty.
- **With an account** the list is kept there and is the same on every device where you log in. What you followed in a browser before joins it the first time you log in there. When you log out, the list leaves that browser and stays in your account.
- **Checked every day.** The scan checks the terms on people's accounts every day, from the scan after you follow one: up to {{followedTerms}} besides the ones it finds itself, and past that they take turns. A term no extension uses yet has no reading until the first one appears.
- **Feed of your list.** **Copy feed address** on [Following](/following) gives a feed address that holds your list (`/follow.xml?t=…&i=…`). Add it to any feed reader; it keeps working without this browser. The address holds the list as it was when you copied it.
- Up to 50 terms and 50 extensions.

## Alerts

An alert is a term the scan newly called Build now or Watch, or a new opening (a leader delisted or gone stale), compared with the day before.

- **Feed**: [/feed.xml](/feed.xml) is an Atom feed of the last 30 days. Add it to any feed reader.
- **Slack and e-mail**: if you run your own copy of the scan, alerts are sent once a day after it when the repository has the secrets `SLACK_WEBHOOK_URL` or `ALERT_EMAIL_TO`.

[Alerts and data](/export) lists the latest alerts.

## Downloads

Everything the pages show can be downloaded from [Alerts and data](/export):

| File | What is in it |
| --- | --- |
| `terms.csv` | every checked term on every day: entrants, their users, leader users, verdict, score |
| `days.json`, `terms.json` | the index of scans and of terms by day |
| `feed.json` | the alerts |
| `runs/<day>/…` | one scan: `day.json`, `judged.csv`, `report.csv`, `new.csv`, `gaps.json`, `summary.md` |

The files are plain JSON, CSV and Markdown.

Some parts of the site can ask you to log in, or can be used a number of times a day. When that happens the page says so, and when the next ones come.

## AI agents

An MCP server at `/mcp` lets an AI agent read the scan, check a term and look up extensions. [Agent](/agent) has a prompt you paste into your agent (Claude Code, Codex, Cursor, VS Code, Gemini CLI, Windsurf); the agent adds the server itself and checks that it works. The same page lists the server's tools and the setup for each app by hand.

Each page of this guide can also be read as plain Markdown: use **Markdown** at the top of the page.
