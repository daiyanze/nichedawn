# Working in this repository

The site's front end (web/) is built on lean, this repository's own framework (lean/). Before writing or changing
code under web/ or lean/, read [lean/AGENTS.md](lean/AGENTS.md): what to write in its JSX, signals, pages and
tests, and the mistakes that look right from React but are wrong here. Messages that start with `lean:` name a
mistake and its fix.

## Branches

- Start from `develop` and open pull requests against `develop`. A merge there goes to the staging site only (docs/operations.md, "Staging").
- `main` is the live site. Only Grant decides when it goes live: then a copy of `develop`, the branch `go-live`, is merged into `main` with a merge commit, never squashed (docs/operations.md, "Staging"). Never open a pull request from `develop` itself: GitHub deletes a merged branch.
- An urgent fix may go straight to `main` when he asks for it; merge `main` back into `develop` right after.
- `main` stays the default branch: GitHub runs the scheduled scan and deploy from it.

## Commands

- `npm run -s typecheck`: four TypeScript projects (root without DOM, web, lean, extension).
- `bun test`: every test; `bun test lean/test/x.test.ts` for one file.
- `bun lean/test/chrome.ts`: lean's DOM tests in a real Chrome (focus, input methods); run it after changing lean's drawing.
- `DATA_DIR=<a clone of the data repository> bun run build`: the site into public/ (an empty folder works too).
- `bun run routes`: write web/routes.gen.ts again after adding or renaming a page in web/pages/.
- `bun run release <major|minor|patch>`: start the next version (docs/operations.md, "Releases"). Only when a release is asked for; other changes leave the version and CHANGELOG.md alone.

## English articles

Before writing or rewriting an article in English (a blog post, a launch post), read [docs/writing/english.md](docs/writing/english.md) and follow its steps. It is Grant's own process, with the skills it uses beside it.

## Chinese articles

Before writing or rewriting an article in Chinese, read [docs/writing/chinese.md](docs/writing/chinese.md) and follow its steps. It is a separate process of Grant's, with its own skills. Putting a finished English article into Chinese uses its steps 3 to 5.

## Grant's voice

Any article in either language is written in the voice of the skill [grant-voice](.claude/skills/grant-voice/SKILL.md). The two processes above use it in their first step and again in the audit.

## Interface text

- English in the code; Chinese in web/shell/zh.ts. A new phrase gets its Chinese there in the same change.
- No "·" as a separator and no "→" arrows: set facts apart with space (`<Facts>`), and ranges with "–".
- Calls are Build now, Watch and Skip; a status is a coloured dot and plain words, not a filled pill.
- Short labels end without a full stop.

## Interface design

For any change to how a page, the extension or an email looks or is used:

1. Before drawing, look through https://recent.design for the designs closest to the screen at hand (its layout, controls and density) and work from those. Name the ones used, with links, in the pull request. If the site can't be reached, say so; don't cite designs from memory.
2. Use two skills while designing, to keep out generic AI looks. If one can't be had, say so.
   - `ui-ux-pro-max`, installed as a plugin.
   - `deslop-ui`: read [its SKILL.md](https://raw.githubusercontent.com/gwevans/skills/245764e1c96afdbc2876e6caf2bfa5d4bef48848/skills/deslop-ui/SKILL.md) before drawing, and check the result against each of its sections before the review in step 4. The link is to the version that was read for this file (24 December 2026). Its repository has no license, so don't copy the file or its text into this one.
3. Explain with the interface, not with sentences: position, grouping, icons, colour, state, a default, an example, a disabled control. Add words only where someone would be stuck without them, and keep them short. Icon-only controls still need an accessible name, and colour is never the only sign.
4. When the design is done, review it once as a user would: open the built pages, on desktop and phone widths, light and dark, and do the main task. List everything that makes it harder to use, most severe first:
   - Blocks: the task can't be finished, or the result misleads.
   - Slows: it can be finished, but with hesitation, extra steps or mistakes.
   - Polish: noticeable, but costs no time.
5. Give each point where it is, what goes wrong for the user, and a concrete change that would fix it. Put the list in the pull request and in the reply to Grant.

Where these disagree, the first in this list decides: what Grant asks for, this file, the site's existing theme, type and components, `deslop-ui`, `ui-ux-pro-max`. On contrast, focus, touch size and labels for screen readers, `ui-ux-pro-max` comes before `deslop-ui`. In practice, for `deslop-ui`:

- Trend lines stay smoothed (web/components/smooth.ts), and the current menu item keeps its heavier weight. Neither is a fault to fix in passing.
- A tooltip must also open by tap and by keyboard. What someone needs in order to act is never only in a tooltip.
- Deleting text stops at prices, terms, consent, privacy, and the date or sample size without which a figure misleads.
- Locked features stay visible, as it says. A feature switched off in the admin pages is different: every mention of it goes.
- Drawing about three options and waiting is for a large redesign only. Other changes go ahead without waiting.
