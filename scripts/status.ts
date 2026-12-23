/**
 * The status page's Worker (src/status, status.jsonc).
 *
 *   bun run status           build it into dist-status/
 *   bun run status:deploy    build, make its database the first time, and upload
 */
import { rm } from "node:fs/promises";
import { databaseId, sh } from "./d1";

await rm("dist-status", { recursive: true, force: true });
const r = await Bun.build({ entrypoints: ["src/status/index.ts"], outdir: "dist-status", target: "browser", conditions: ["workerd", "worker"], format: "esm", minify: true });
if (!r.success) { for (const l of r.logs) console.error(l); process.exit(1); }
for (const o of r.outputs) console.log(o.path.replace(process.cwd() + "/", ""), `${(o.size / 1024).toFixed(1)} KB`);
if (process.argv.includes("--deploy")) {
  await databaseId("nichedawn-status");
  console.log(await sh(["bunx", "wrangler", "deploy", "-c", "status.jsonc"]));
}
