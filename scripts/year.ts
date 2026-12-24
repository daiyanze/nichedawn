/**
 * Count the figures of the yearly report (src/year.ts) over the store as the latest scan listed it, and write them to
 * docs/report/<year>.json, which the build makes into /report/<year>. The file is committed: the report stays as it was
 * published, and running this again before that brings it up to the day.
 *
 *   bun run year [DATA_DIR] [YEAR]
 */
import { join } from "node:path";
import { REMOVED } from "../src/config";
import { loadSummaries } from "../src/full";
import { knownItems, parseSnapshot } from "../src/pipeline";
import { DirStore } from "../src/store";
import type { CatalogItem } from "../src/types";
import { countYear } from "../src/year";
import { takeRemoved } from "./removed";

const data = process.argv[2] ?? "data", st = new DirStore(data);
await takeRemoved(data);
const day = (await Bun.file(join(data, "snap/LATEST")).text()).trim(), year = Number(process.argv[3] ?? day.slice(0, 4));
const listed = parseSnapshot(await Bun.file(join(data, `snap/${day}.txt`)).text());
const known = await knownItems(st, new Map(Object.entries(JSON.parse((await st.getText("catalog/items.json")) ?? "{}") as Record<string, CatalogItem>)));
const y = countYear(year, day, [...known.values()].filter((x) => listed.has(x.id) && !REMOVED.includes(x.id)), await loadSummaries(st));
await Bun.write(`docs/report/${year}.json`, JSON.stringify(y, null, 1) + "\n");
console.log(`docs/report/${year}.json: ${y.launched} of ${y.listed} extensions were created in ${year}, up to ${y.last}`);
