# Nichedawn for Chrome (extension)

Press the icon on any website and a panel slides in over the page: how many extensions are made for it, which big ones could be
replaced, and what is new. On the Chrome Web Store, which lets no extension into its pages, the icon opens the side panel instead: beside
an extension's page it shows what that page does not say: its place in the category, drawn on the category itself, who else is there, how crowded the words of its name
are, the permissions it asks for, its publisher's others, its Firefox version and how it moved (`src/beside.ts` at the root). Manifest V3, no popup, no options page.

## Load it in Chrome

1. `bun install` at the repository root, then `bun run ext:build`. The extension is written to `extension/dist`.
2. Open `chrome://extensions`, turn on **Developer mode** (top right).
3. **Load unpacked** and pick the `extension/dist` folder.
4. Pin Nichedawn from the puzzle-piece menu, then click its icon on any website: the panel slides in from the right.
5. Open an extension in the store and press the icon: the side panel shows that extension.

After a rebuild, press the reload arrow on the extension's card in `chrome://extensions`.

To try it against a local copy of the site (`bun run dev` serves on http://localhost:8787):
`NICHEDAWN_SITE=http://localhost:8787 bun run ext:build`. That build may only be used for testing.

## What it shows

- **On a website** (`src/sitepanel.ts`, in a frame that `src/slide.ts` puts in the page): the number of extensions made for it and who
  has the users, then one list at a time. **Openings** are extensions with 1,000 users or more that left the store, had no update for a
  year or are rated under 3.5; **What's new** has the ones launched in 90 days and the ones growing fast; **Most used** the biggest five.
  A click on one shows its numbers, its reviews and a prompt that lets your own AI sort the bad ones. Another website can be typed in the box.
  The icon, the cross and Esc close it. It stays on the next page of the same website; another website needs another press, because
  Chrome gives access for one website at a time. It works without a login, up to the number of uses set for visitors.

- **On an extension's store page**: what that page does not say: how its users and rating moved, when it launched, its place in its
  category, what it changed, and extensions with a similar name in the category, with the ones that are old or rated low marked. The rating
  and the last update are left to the store page, as our reading can be two weeks older. It works without a login, up to the number of uses set for visitors (10 a day at first).
- **Anywhere else in the store, and on Chrome's own pages**: a box to look up a website, with some to try. It is the panel over a website
  again, in the side panel (`sitepanel.html?side`).
- **My extensions** (top right): after a click and Chrome's own question, which of the installed extensions are not in the
  store's list any more, and which have had no update in over two years. A name opens Chrome's page of that extension.
- **When the site asks for a login**: how to make a personal token on the account page, and a box to paste it in.
  The panel stays connected until you press **Disconnect** at the foot of the side panel or revoke the token.

## Where the numbers come from

All from the public site in `src/config.ts` (`SITE`), the same files and answers the pages use:

| What | Source |
| --- | --- |
| whether a token pasted here works | `/data/index/days.json` |
| every extension in the store with the day of its last update, 2.8 MB (`src/listed.ts` at the root) | `/data/listed.bin` |
| the extensions made for a website | `/api/sites/here?s=` |
| one extension, on its store page | `/api/item/here?id=` |

Each extension's and website's answer is kept in `chrome.storage.local` until the end of the local day. Nothing
is asked while the extension is not in use.

## A place for a sponsor

`#sponsor` in `sidepanel.html` is one line at the foot of the side panel. Nothing fills it yet, and empty it takes no room. When it is used: it
says "Sponsor", can be closed, is not shown to people with Pro, and is the same for everybody, whatever extension or website they look at (the
Chrome Web Store allows ads, but not ones chosen from what a person does). It stays out of the panel over a web page, where it could pass for the page's own.

## Privacy and permissions

`activeTab` and `scripting`: pressing the icon, and nothing else, gives access to that one tab until it leaves the website. It is used to read
the website's name (`github.com`, never the page's address or content) and to put the panel's frame there. The name is sent to the
Nichedawn site to look the website up. Neither permission shows a warning when the extension is installed.

`sidePanel`, `storage`, the site's own origin, and `chromewebstore.google.com`: with that origin Chrome gives the
panel the address of store tabs and of no others, so the `tabs` permission ("Read your browsing history") is not needed.
No content script waits on any page, no page is read, no browsing history is kept or sent, no remote code. What is sent is
the name of a website when the icon is pressed on it or it is looked up in a box, the ID of the extension whose store page is open beside the side panel and, once you connect your account, your token, to the Nichedawn site and nowhere else. The token
is kept in this browser (`chrome.storage.local`).

`management` is optional: Chrome asks for it when **My extensions** is used, not at install, and the panel gives it back as
soon as the list is read (`src/installed.ts`). The panel downloads the list of the whole store and compares on the person's
computer, so the site never learns which extensions they have. Do not look them up one by one through `/api/item/here`: that
would tell it. Do not touch `chrome.management` before the permission is granted: Chrome then keeps the object without `getAll`
for as long as the panel is open.

## Publish a new version

Raise `version` in `manifest.json` and merge. `.github/workflows/extension.yml` then builds, uploads and submits it
(`extension/publish.ts`, Chrome Web Store API v2), and Google puts it online once its review passes. While a review is still
running the new version waits: the workflow looks again every day. Nothing is sent when the store already has that version, so
a change to the extension without a higher version stays unpublished.

`bun run ext:pack` writes the same package to `extension/nichedawn-extension-<version>.zip`. It is also attached to the newest entry on the
[Releases page](https://github.com/daiyanze/nichedawn/releases/latest), for an upload by hand. The API cannot make a
new listing or change its texts and pictures: those are edited in the [developer dashboard](https://chrome.google.com/webstore/devconsole).

The workflow needs, in the repository's Actions settings: the secret `CWS_KEY` (the JSON key of a Google Cloud service account
whose address is entered in the dashboard under Account) and the variables `CWS_PUBLISHER` (publisher ID) and `CWS_ITEM`
(the extension's ID). Without them it does nothing.

## Code

`src/url.ts` (address to extension), `src/page.ts` (language, theme and storage), `src/i18n.ts` (English and Chinese, from the browser's
language), `src/cache.ts`, `src/api.ts`, `src/token.ts`, `src/data.ts`, `src/installed.ts`,
`src/panel.ts` (the side panel), `src/sitepanel.ts` (the panel over a page), `src/slide.ts` (puts it there), `src/background.ts` (the icon). The site's landing page shows the panel over a website too, on a made-up one
(`?sample`, `src/sample.ts` at the root). Tests: `bun test extension`.
