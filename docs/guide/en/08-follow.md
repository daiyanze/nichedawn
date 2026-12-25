---
title: <!--on following-->Following<!--on feed-->, alerts<!--/on--><!--/on--><!--off following-->Alerts<!--/off--><!--on mcp--> and agents<!--/on-->
group: Use the site
description: Follow the scan without opening the site<!--on mcp-->, or hand it to an AI agent<!--/on-->
---
# <!--on following-->Following<!--on feed-->, alerts<!--/on--><!--/on--><!--off following-->Alerts<!--/off--><!--on mcp--> and agents<!--/on-->

<!--on following-->
## Following

Press **Follow** on a term's page or an extension's page, or type a term on [Following](/following). That page shows what changed for each of them in the last 30 days: a new call, more or fewer new extensions, a leader that grows, an extension that gains users, changes its name, summary, version or permissions, or leaves the store.

The box on Following offers terms the scan already has readings of: some worth a look when it is empty, and the ones that match as you type. While you follow fewer than five terms, the page also shows four worth a look, each with the users of its biggest new extension; the star follows one. Any other term can be followed too, in letters and digits, up to six words.

- **Without an account** the list is kept in this browser only. Another browser or device starts empty.
- **With an account** the list is kept there and is the same on every device where you log in. What you followed in a browser before joins it the first time you log in there. When you log out, the list leaves that browser and stays in your account.
- **Checked every day.** The scan checks the terms on people's accounts every day, from the scan after you follow one: up to {{followedTerms}} besides the ones it finds itself, and past that they take turns. A term no extension uses yet has no reading until the first one appears. The extensions on people's accounts are read every day as well, up to {{followedItems}}, the most followed first.
<!--on feed-->
- **Feed of your list.** **Copy feed address** on [Following](/following) gives a feed address that holds your list (`/follow.xml?t=…&i=…`). Add it to any feed reader; it keeps working without this browser. The address holds the list as it was when you copied it.
<!--/on-->
<!--on weekly-->
- **Scheduled mail.** With an account you can turn it on under Mails on your [account page](/account). It comes every few days, and that page says how often and when the next one is due. It tells you what changed for your list since the last one: a new call, more or fewer new extensions, a user count that moved by {{weeklyShare}} or more, a new name, summary, version, publisher name, permission or site, or an extension that left the store. Without such a change no mail comes. Every mail has a link that turns it off.
<!--/on-->
- Up to 50 terms and 50 extensions.
<!--/on-->

<!--on mine-->
## My extensions

[My extensions](/mine) is a list for the extensions you publish. For each it shows the users day by day and how many of the extensions launched at the same time have fewer.

- **The same time** means launched up to {{mineNear}} days before or after yours, and still in the store. The page says how many there are. Extensions for which the store shows no user count are left out and counted apart. With fewer than {{mineEnough}} there is no comparison.
- **Read every day.** The scan reads the extensions on people's lists every day. One that has just launched has numbers after about a day.
- **New extensions like yours.** Below each extension the page lists what other publishers launched after it, in the last few weeks, when both the name and the description are close to it. It says what is alike, such as the same name and how much of the descriptions is the same. That does not make it a copy: look at it, and press **Not a copy** when it is none. The page also says how to report a copy to Google. A new extension can appear here a day or two after its launch.<!--on weekly--> With the scheduled mail on, you are told of each one once.<!--/on-->
- The page says how many your list holds. With Pro it holds more. Being on a list does not say whose an extension is, and only you see yours.
<!--/on-->

<!--on listing-->
## Check a listing

[Check a listing](/mine/check) has two sides.

- **Before you submit.** Paste your `manifest.json` or open the file, and add the description for the store page if you have one. The editor marks mistakes in the JSON as you type and can format it. The page goes through {{draftRules}} rules taken from Google's own pages: what Chrome does not accept, what the store refuses, and what can make the review longer. Each finding shows the lines it is about, and links the page it comes from. Press a line to change it. This happens in your browser, and neither text is sent to us. The page cannot see your code or pictures, so passing it does not mean the review will pass.
- **In the store.** Paste the store link of an extension.

Both can be compared with the biggest extensions that have your term in their name or summary, to see where yours differs from most of them: for example, how many of them ask for access to every site. For a draft only the term is sent. What the store ranks by is not public, so this counts what others do and promises no place in the search.
<!--/on-->

<!--on feed-->
## Alerts

An alert is a term the scan newly called Build now or Watch, or a new opening (a leader delisted or gone stale), compared with the day before.

- **Feed**: [/feed.xml](/feed.xml) is an Atom feed of the last 30 days. Add it to any feed reader.
- **Slack and e-mail**: if you run your own copy of the scan, alerts are sent once a day after it when the repository has the secrets `SLACK_WEBHOOK_URL` or `ALERT_EMAIL_TO`.

[Alerts and data](/export) lists the latest alerts.
<!--/on-->

## Limits

Some parts of the site can ask you to log in, or can be used a number of times a day. When that happens the page says so, and when the next ones come.

<!--on mcp-->
## AI agents
<!--/on-->
<!--off mcp-->
## Markdown
<!--/off-->

<!--on mcp-->
An MCP server at `/mcp` lets an AI agent read the scan, check a term and look up extensions. [Agent](/agent) has a prompt you paste into your agent (Claude Code, Codex, Cursor, VS Code, Gemini CLI, Windsurf); the agent adds the server itself and checks that it works. The same page lists the server's tools and the setup for each app by hand.
<!--/on-->

Each page of this guide can also be read as plain Markdown: use **Markdown** at the top of the page.
