# Nichedawn side panel (Chrome extension)

While you search the Chrome Web Store, a side panel shows Nichedawn's reading of the term you searched,
without leaving the page. Anywhere else it lists the terms the newest scan found and takes any term you
type. Manifest V3, one side panel, no popup, no options page. Not published to the store.

## Load it in Chrome

1. `bun install` at the repository root, then `bun run ext:build`. The extension is written to `extension/dist`.
2. Open `chrome://extensions`, turn on **Developer mode** (top right).
3. **Load unpacked** and pick the `extension/dist` folder.
4. Pin Nichedawn from the puzzle-piece menu, then click its icon: the side panel opens.
5. Search the store, e.g. `https://chromewebstore.google.com/search/chatgpt dots`: the panel shows the reading.

After a rebuild, press the reload arrow on the extension's card in `chrome://extensions`.

To try it against a local copy of the site (`bun run dev` serves on http://localhost:8787):
`NICHEDAWN_SITE=http://localhost:8787 bun run ext:build`. That build may only be used for testing.

## What it shows

- **On a store search** (`chromewebstore.google.com/search/<words>`): the term, its verdict (Build now, Watch, Skip) and status (New, Heating,
  Crowded, Taken, Suspected spam, Dormant), the window left and the early score, term age with the day
  the first entrant launched, entrants, the leader's users and their change over about a week, a
  one-sentence conclusion from a fixed template, up to five extensions already in (each opens its
  Nichedawn page), **Copy build brief** (Markdown for a coding agent) and a link to the term's page. The
  date of the data is under the numbers. A term no scan has checked shows "No record yet" and a
  **Check it now** button (the site's instant check).
- **Anywhere else**: a box to check any term, and today's new terms (first checked by the newest scan),
  each with status, age, entrants and window left. The icon's badge shows how many there are.

- **My extensions** (top right): after a click and Chrome's own question, which of the installed extensions are not in the
  store's list any more, and which have had no update in over two years. A name opens Chrome's page of that extension.
- **When the site asks for a login**: how to make a personal token on the account page, and a box to paste it in.
  The panel stays connected until you press **Disconnect** under today's terms or revoke the token.

## Where the numbers come from

All from the public site in `src/config.ts` (`SITE`), the same files and answers the pages use:

| What | Source |
| --- | --- |
| newest scan day | `/data/index/days.json` |
| days a term was checked, the leader's users each day (week change) | `/data/index/terms.json` |
| status, early score, age, entrants, leader pace | `/data/runs/<day>/judged.csv` |
| biggest extensions, days left, openings | `/data/runs/<day>/briefs.json` |
| every extension in the store with the day of its last update, 2.8 MB (`src/listed.ts` at the root) | `/data/listed.bin` |
| a term no scan checked | `/api/check?term=` (limited to 10 a minute; a 429 shows "Try again later") |

Each term's answer is kept in `chrome.storage.local` until the end of the local day. The badge is
refreshed by `chrome.alarms` once a day at 23:30 UTC (08:30 JST, after the daily deploy), at browser start
and on install.

## Privacy and permissions

`sidePanel`, `tabs` (to read the active tab's address), `storage`, `alarms`, and the site's own origin.
No content script, no page is read, no browsing history is kept or sent, no remote code. What is sent is
the term and, once you connect your account, your token, to the Nichedawn site and nowhere else. The token
is kept in this browser (`chrome.storage.local`).

`management` is optional: Chrome asks for it when **My extensions** is used, not at install, and the panel gives it back as
soon as the list is read (`src/installed.ts`). The panel downloads the list of the whole store and compares on the person's
computer, so the site never learns which extensions they have. Do not look them up one by one through `/api/item`: that
would tell it. Do not touch `chrome.management` before the permission is granted: Chrome then keeps the object without `getAll`
for as long as the panel is open.

## Code

`src/url.ts` (address to term), `src/model.ts` (a reading from the scan or the instant check),
`src/words.ts` (conclusion and build brief), `src/i18n.ts` (English and Chinese, from the browser's
language; the site's terms and its `web/shell/zh.ts`), `src/cache.ts`, `src/api.ts`, `src/token.ts`, `src/data.ts`, `src/installed.ts`,
`src/panel.ts` (the panel), `src/background.ts` (badge). Tests: `bun test extension`.
