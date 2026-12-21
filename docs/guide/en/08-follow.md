---
title: Alerts, data and agents
group: Use the site
description: Follow the scan without opening the site, download everything, or hand it to an AI agent
---
# Alerts, data and agents

## Alerts

An alert is a term the scan newly called Build now or Watch, or a new opening (a leader delisted or gone stale), compared with the day before.

- **Feed**: [/feed.xml](/feed.xml) is an Atom feed of the last 30 days. Add it to any feed reader.
- **Slack and e-mail**: if you run your own copy of the scan, alerts are sent once a day after it when the repository has the secrets `SLACK_WEBHOOK_URL`, or `RESEND_API_KEY` with `ALERT_EMAIL_FROM` and `ALERT_EMAIL_TO`.

[Alerts and data](/export) lists the latest alerts.

## Downloads

Everything the pages show can be downloaded from [Alerts and data](/export):

| File | What is in it |
| --- | --- |
| `terms.csv` | every checked term on every day: entrants, their users, leader users, verdict, score |
| `days.json`, `terms.json` | the index of scans and of terms by day |
| `feed.json` | the alerts |
| `runs/<day>/…` | one scan: `day.json`, `judged.csv`, `report.csv`, `new.csv`, `gaps.json`, `summary.md` |

The files are plain JSON, CSV and Markdown. Nothing needs a key.

## AI agents

An MCP server at `/mcp` lets an AI agent read the scan, check a term and look up extensions. [Agent](/agent) has a prompt you paste into your agent (Claude Code, Codex, Cursor, VS Code, Gemini CLI, Windsurf); the agent adds the server itself and checks that it works. The same page lists the server's tools and the setup for each app by hand.

Each page of this guide can also be read as plain Markdown: use **Markdown** at the top of the page.
