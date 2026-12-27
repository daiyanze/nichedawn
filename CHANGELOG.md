# Changelog

What changed on [nichedawn.com](https://nichedawn.com) for the people who use it, newest first. How a version is made and numbered is in the [operations guide](docs/operations.md#releases).

## 1.2.0 (2026-12-27)

### Accounts and prices

- A new account has the daily limits of Pro for its first 7 days. No card is needed and it ends by itself. Accounts from before got the same 7 days, counted from 26 December
- After those 7 days most features need Pro. What is open without a login stays open, among it the track record and one instant check a day, and so do your account and your lists. The [pricing page](https://nichedawn.com/pricing) has the details
- Pro by the month and by the year are one card with a switch, which shows what a year saves
- The pricing page lists how much you can use of a subscription and still get all of your money back
- The [privacy policy](https://nichedawn.com/legal/privacy) and the [terms](https://nichedawn.com/legal/terms) cover the trial

### The front page

- A new picture: the store as a planet, by day in the light theme and by night in the dark one
- It answers: point at a tile to see what it stands for, use the sun or the moon to change the theme, and check an idea of your own in the empty place

### Blog

- [How many Chrome extensions share a name?](https://nichedawn.com/blog/names-already-taken)
- [How many ratings does a Chrome extension get?](https://nichedawn.com/blog/how-many-ratings)
- [Before you submit a Chrome extension, check these things](https://nichedawn.com/blog/before-you-submit)
- Earlier posts are edited, with two facts corrected

### Also

- When a morning's numbers can't be saved at once, the day is filled in later by itself
- The Chrome extension says when your trial is over and links to the prices. Its own number is still 1.2.0

## 1.1.0 (2026-12-25)

### Before you build

- Extensions by website: look up a website and see which extensions ask for it by name, and which of the big ones are left open
- A name check against every extension in the Chrome Web Store and the add-ons on Firefox
- Port gaps, the other way: what people use on Firefox and Chrome has nothing like
- A term's page shows how the extensions that already have it did, next to the whole store
- Verdicts ask whether people install the new extensions of a term, not only how many there are

### Looking at the store

- Two to five extensions side by side
- What users complain about: ways to an extension's bad reviews, the low ratings of its Firefox version, and a mark when its rating falls
- Which extensions have in-app purchases, and which have many users but few ratings
- What an extension changed in its name and summary, with its users around that day

### Your own extensions

- My extensions: how yours do beside others launched at the same time, and a notice when a new one looks much like yours
- A listing check for an extension in the store, or for a manifest before you submit it
- A launch helper: where to tell people about a new extension, and what each place asks for

### Chrome extension 1.2.0

- On any website, a panel with the extensions made for it: the biggest, the openings and what moved lately
- On a store page, what the store does not say: its rank in the category, its growth, the keywords in its name and similar extensions
- No login needed for a few looks a day
- The terms of the day and the check of terms in store search are gone from it. An older copy you loaded yourself has to be replaced with this one

### The site

- Lists come 25 rows a page, and each page counts as one use. Free and Pro limits for a day have changed: the [pricing page](https://nichedawn.com/pricing) has them
- New extensions are read again every day, those of the last 90 days about every 3 days, the others about every 14
- Lists open faster, and an address that names nothing gets a page that says so
- New posts on the [blog](https://nichedawn.com/blog)

## 1.0.0 (2026-12-23)

The first numbered version: Nichedawn is open to everyone at [nichedawn.com](https://nichedawn.com).

### Finding terms

- A scan every morning reads the Chrome Web Store's sitemap and every new listing, and finds the terms that suddenly turn up in new extensions
- Every term gets a verdict (Build now, Watch or Skip) with its reasons, a status and an early score from 0 to 100
- A page for each term with its trend, who is there and what they leave open, and a prompt to hand to a coding agent
- Port gaps: Chrome terms that few add-ons on Firefox cover
- A track record of every term the scan flagged, hits and misses alike

### Looking at the store

- Extensions: all of them, new ones, ones that left and ones gaining users, with user counts over time
- Extension pages with permissions, versions, ratings, related keywords and similar extensions
- Warning signs on big extensions: losing users, asking for new permissions, changing hands, out of date
- An instant check of any term

### Keeping up

- Follow terms and extensions; followed terms are checked by the scan every day
- A daily list of alerts as an Atom feed, and a weekly report
- An MCP server, so an AI assistant can read the scan, with setup for each app on the Agent page
- A Chrome side panel extension, built from this repository for now

### Accounts and Pro

- Log in with Google, GitHub or a code by mail; the account page shows what is left of each feature today
- Pro raises the daily limits, for a day, a month or a year

### The site

- English and Chinese, light and dark
- Command palette, keyboard shortcuts, and it installs as an app
- Open tabs move to a new version by themselves
- A status page at [status.nichedawn.com](https://status.nichedawn.com)
