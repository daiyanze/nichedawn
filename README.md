<div align="center">

<img src="docs/assets/logo.svg" width="72" height="72" alt="Nichedawn logo">

# Nichedawn

**See what is taking off in the Chrome Web Store before you build.**

[nichedawn.com](https://nichedawn.com) &nbsp; [User Manual](https://nichedawn.com/manual) &nbsp; [Changelog](CHANGELOG.md)

[![Release](https://img.shields.io/github/v/release/daiyanze/nichedawn?color=c2410c)](https://github.com/daiyanze/nichedawn/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-c2410c)](LICENSE)

</div>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/terms-map-dark.png">
    <img src="docs/screenshots/terms-map-light.png" width="860" alt="Explore: the keywords of one scan on a map of age against growth, with the matching ones listed on the right">
  </picture>
</p>

Every morning Nichedawn checks the whole Chrome Web Store, about 400,000 extensions, for what changed. It finds keywords that suddenly turn up in the names of new extensions and calls each one **Build now**, **Watch** or **Skip**, with the reasons.

Timing is why. On the WhatsApp sound-sticker wave of late 2026-11, extensions published in the first two days reached 6,000 to 30,000 users in about two weeks. Those published four or more days in stayed under 110.

## What you can do with it

- **Find an idea**: new keywords with a call on each, extensions gaining users fast, and big ones left without updates.
- **Check an idea**: type a keyword, a website or a name and see who is already there and how they are doing.
- **Follow it**: see how your own extensions and the ones you follow change from day to day.
- **Use it where you work**: a [Chrome extension](extension/README.md) that shows what is made for the website you are on, and an [MCP server](docs/internals.md#mcp) for AI assistants.

It also keeps a [track record](https://nichedawn.com/record) of what became of every keyword it flagged, misses included. Most of the site needs a free account.

<p align="center"><a href="https://nichedawn.com/api/sponsor/github"><img src="https://nichedawn.com/api/sponsor/github.svg" alt="Sponsor"></a></p>

## How it works

1. Compare the store's public sitemap with yesterday's and read the page of every new extension.
2. Find the words that cluster in new names, and collect the extensions that have them.
3. Judge each keyword by whether people install its new extensions. [The rules](docs/internals.md#verdicts) are fixed and no language model is involved.
4. Save the results to a data repository and Cloudflare D1, and publish the site.

The scan runs on GitHub Actions and the site on Cloudflare Workers. It reads only the sitemap and public extension pages, says who it is, and slows down when the store asks.

## Run it locally

Needs [Bun](https://bun.sh) 1.x.

```sh
bun install
bun run scan                    # one day of results into ./data; the first run only records a baseline
DATA_DIR=data bun run build     # the Worker and the pages
bun run dev                     # http://localhost:8787
```

`bun run dev:web` shows changes to the pages as you save. `bun test` and `bun run typecheck` check everything.

## Self-hosting

A GitHub account and a Cloudflare account with Workers and D1 are enough.

1. Fork this repository and create an empty data repository. Put your own names in `USER_AGENT` ([`src/config.ts`](src/config.ts)), `HOME` ([`src/home.ts`](src/home.ts)) and `FROM` ([`src/mail.ts`](src/mail.ts)).
2. Add the [secrets](docs/operations.md#secrets), and set the variable `DATA_REPO` to your data repository as `owner/name`.
3. Run `scan` and then `deploy` from the Actions tab. After that both run every morning, and new keywords show from the second day on.

Who may see what is up to [`LOGIN` and the admin pages](docs/operations.md#accounts). Please keep the scan polite: at most once a day, with the default pace.

## More

- [Internals](docs/internals.md): project layout, verdict rules, data files and tables, each feature
- [Operations](docs/operations.md): daily jobs, settings, secrets, staging, releases
- [lean](lean/README.md): the small front-end framework the site is built on

## Contributing

Issues and pull requests are welcome. Open an issue first for anything bigger than a small fix, and branch from `develop`. Run `bun run typecheck && bun test && bun run build` before pushing. A change to the verdict rules needs a test and the store evidence behind it. Do not commit scan data or secrets.

## License

[MIT](LICENSE) © 2026 Nichedawn
