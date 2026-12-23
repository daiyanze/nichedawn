# Working in this repository

The site's front end (web/) is built on lean, this repository's own framework (lean/). Before writing or changing
code under web/ or lean/, read [lean/AGENTS.md](lean/AGENTS.md): what to write in its JSX, signals, pages and
tests, and the mistakes that look right from React but are wrong here. Messages that start with `lean:` name a
mistake and its fix.

## Commands

- `npm run -s typecheck`: four TypeScript projects (root without DOM, web, lean, extension).
- `bun test`: every test; `bun test lean/test/x.test.ts` for one file.
- `bun lean/test/chrome.ts`: lean's DOM tests in a real Chrome (focus, input methods); run it after changing lean's drawing.
- `DATA_DIR=<a clone of the data repository> bun run build`: the site into public/ (an empty folder works too).
- `bun run routes`: write web/routes.gen.ts again after adding or renaming a page in web/pages/.
- `bun run release <major|minor|patch>`: start the next version (README, "Releases"). Only when a release is asked for; other changes leave the version and CHANGELOG.md alone.

## Interface text

- English in the code; Chinese in web/shell/zh.ts. A new phrase gets its Chinese there in the same change.
- No "·" as a separator and no "→" arrows: set facts apart with space (`<Facts>`), and ranges with "–".
- Calls are Build now, Watch and Skip; a status is a coloured dot and plain words, not a filled pill.
- Short labels end without a full stop.
