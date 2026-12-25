/**
 * Versions of the site: package.json has the number, CHANGELOG.md what is in it (docs/operations.md, "Releases").
 *
 *   bun run release <major|minor|patch>   starts the next version: raises the number and drafts its part of CHANGELOG.md
 *                                         from the commits since the last tag
 *   bun run release notes                 prints the text of the GitHub release (.github/workflows/release.yml)
 */
const REPO = "https://github.com/daiyanze/nichedawn";
export const DRAFT = "<!-- draft: rewrite this list for the people who use the site, then delete this line -->";
export const LEVELS = ["major", "minor", "patch"] as const;
export type Level = (typeof LEVELS)[number];
export interface Part { version: string; day: string; text: string }

export function next(version: string, level: Level) {
  const n = version.split(".").map(Number), i = LEVELS.indexOf(level);
  return n.map((x, k) => (k < i ? x : k === i ? x + 1 : 0)).join(".");
}

/** The versions in CHANGELOG.md, newest first: each starts at a line "## 1.2.0 (2026-12-23)". */
export function parts(changelog: string): Part[] {
  const heads = [...changelog.matchAll(/^## (\d+\.\d+\.\d+) \((\d{4}-\d\d-\d\d)\)$/gm)];
  return heads.map((h, i) => ({ version: h[1], day: h[2], text: changelog.slice(h.index + h[0].length, heads[i + 1]?.index).trim() }));
}

/** CHANGELOG.md with a drafted part for a new version on top. */
export function draft(changelog: string, version: string, day: string, commits: string[]) {
  const part = `## ${version} (${day})\n\n${DRAFT}\n\n${commits.map((c) => `- ${c}`).join("\n")}\n\n`;
  const at = changelog.search(/^## /m);
  return at < 0 ? `${changelog.trimEnd()}\n\n${part}` : changelog.slice(0, at) + part + changelog.slice(at);
}

/** The text of a version's GitHub release: its part of the changelog, and a link to every change in it. */
export function notes(changelog: string, version: string) {
  const all = parts(changelog), i = all.findIndex((p) => p.version === version);
  if (i < 0) throw new Error(`CHANGELOG.md has no part for ${version}`);
  const before = all[i + 1]?.version;
  const link = before ? `${REPO}/compare/v${before}...v${version}` : `${REPO}/commits/v${version}`;
  return `${all[i].text}\n\n[Every change in this version](${link})\n`;
}

if (import.meta.main) {
  const what = process.argv[2], pkg = await Bun.file("package.json").text(), log = await Bun.file("CHANGELOG.md").text();
  const version = (JSON.parse(pkg) as { version: string }).version;
  if (what === "notes") process.stdout.write(notes(log, version));
  else if (LEVELS.includes(what as Level)) {
    await Bun.$`git fetch --quiet --tags origin`;
    // a version already in the files but not out yet has no tag: finish that one first
    if (!(await Bun.$`git tag --list v${version}`.text()).trim()) throw new Error(`v${version} is not released yet`);
    const commits = (await Bun.$`git log --no-merges --reverse --format=%s v${version}..HEAD`.text()).trim().split("\n").filter(Boolean);
    if (!commits.length) throw new Error(`nothing new since v${version}`);
    const to = next(version, what as Level), day = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10); // JST
    await Bun.write("package.json", pkg.replace(`"version": "${version}"`, `"version": "${to}"`));
    await Bun.write("CHANGELOG.md", draft(log, to, day, commits));
    console.log(`${to}: ${commits.length} commits drafted in CHANGELOG.md`);
  } else throw new Error("bun run release <major|minor|patch|notes>");
}
