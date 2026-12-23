/** Builds the extension and zips extension/dist into extension/nichedawn-extension-<version>.zip, the package the Chrome Web Store takes. */
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";

export async function pack(): Promise<{ file: string; version: string }> {
  if (process.env.NICHEDAWN_SITE) throw new Error("NICHEDAWN_SITE is set: a test build is never packed for the store");
  const here = import.meta.dir;
  await $`bun run ${join(here, "build.ts")}`;
  const { version } = (await Bun.file(join(here, "dist/manifest.json")).json()) as { version: string };
  const file = join(here, `nichedawn-extension-${version}.zip`);
  await rm(file, { force: true });
  await $`zip -qrX ${file} .`.cwd(join(here, "dist"));
  return { file, version };
}

if (import.meta.main) console.log((await pack()).file);
