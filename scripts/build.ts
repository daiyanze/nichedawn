/**
 * Bun is the bundler: the Worker into dist/, the web app into public/, and the scan's page data
 * (DATA_DIR, default ./data: index/*.json and runs/<day>/*) into public/data/, with the alert feed, the
 * all-days CSV and the name list of the instant check written next to it. Wrangler uploads them as they are.
 */
import { cp, mkdir, readdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { feedAlerts } from "../src/alerts";
import { csv } from "../src/csv";
import { devIndex } from "../src/devs";
import { fates } from "../src/fates";
import { countFew, fewFile } from "../src/few";
import { agesOf } from "../src/reread";
import { goneNames, nameShards } from "../src/names";
import { slugName } from "../src/cws";
import { lateFiles } from "../src/alike";
import { rawSummaries } from "../src/full";
import { fullNames } from "../src/naming";
import { record } from "../src/record";
import { weekly } from "../src/weekly";
import { itemListed, sitemap, termIndexed } from "../src/summary";
import { today, type Today } from "../src/today";
import { landingHtml, landingZh, type ScanMeta } from "../src/landing";
import type { Brief } from "../src/brief";
import { SAMPLE_DAY, samples } from "../src/sample";
import { readings } from "../src/readings";
import { readDocs, writeDocs } from "../lean/docs";
import { blogFiles, blogUrls, toPosts, type Posts } from "../src/blog";
import { legalFiles, legalUrls, type Legal } from "../src/legal";
import { llmsText } from "../src/llms";
import { lostFiles } from "../src/lost";
import { markedManifest } from "../src/mark";
import { manualFiles, manualUrls, type Manual } from "../src/manual";
import { pricingFiles } from "../src/pricing";
import { recordFiles, recordUrls } from "../src/recordpage";
import { weeklyFiles, weeklyUrls, type Report } from "../src/report";
import type { Year } from "../src/year";
import { shownYears, yearFiles, yearListed, yearUrls } from "../src/yearpage";
import type { Payoff, TrackRecord } from "../src/record";
import { readReports } from "./reports";
import { patterns, writeRoutes } from "../lean/fsroutes";
import { docVars } from "../web/lib/docvars";
import { withIcons } from "../web/components/icons";
import { historyIndex, latestRows } from "../web/lib/model";
import { listedFile } from "../src/listed";
import { ALIKE, FEW, NAMING, REMOVED } from "../src/config";
import { knownItems, parseSnapshot } from "../src/pipeline";
import { DirStore } from "../src/store";
import { STAGING } from "./d1";
import { takeRemoved } from "./removed";
import type { CatalogItem, DayData, Gap, TermIndex } from "../src/types";

const data = process.env.DATA_DIR ?? "data";
await rm("dist", { recursive: true, force: true });
await rm("public", { recursive: true, force: true });
await mkdir("public/data", { recursive: true });

// the routes come from the files in web/pages (lean/fsroutes.ts): a page added or renamed is picked up here
if (await writeRoutes("web/pages", "web/routes.gen.ts")) console.log("web/routes.gen.ts: written again from web/pages");
// splitting: each page's code is its own file (web/routes.gen.ts loads it when first opened), shared code goes into chunk-<hash>.js
const web = await Bun.build({ entrypoints: ["web/app.ts", "web/landing.ts", "web/blog.ts"], outdir: "public", target: "browser", format: "esm", minify: true, splitting: true, naming: { entry: "[name].[ext]", chunk: "chunk-[hash].[ext]" } });
// the version of the app: a fingerprint of its code, style and shell, without the data. The page carries it and the Worker knows it (src/updates.ts)
const shell = withIcons(await Bun.file("web/index.html").text()), css = await Bun.file("web/app.css").text();
const code = await Promise.all(web.outputs.filter((o) => !/\/(landing|blog)\.js$/.test(o.path)).map(async (o) => `${o.path.split("/").pop()} ${Bun.hash(await o.arrayBuffer())}`));
const build = Bun.hash([...code.sort(), css, shell].join("\n")).toString(36);
// __PAGES__: which addresses under /app are pages; any other is a 404 (src/lost.ts)
// node:* is Cloudflare's own (nodejs_compat), not a stand-in from the bundler
const worker = await Bun.build({ entrypoints: ["src/index.ts"], outdir: "dist", target: "browser", external: ["node:*"], conditions: ["workerd", "worker"], format: "esm", minify: true, define: { __BUILD__: JSON.stringify(build), __PAGES__: JSON.stringify((await patterns("web/pages")).filter((p) => !/^\/admin(\/|$)/.test(p))), ...(STAGING && { __HOME__: JSON.stringify("https://staging.nichedawn.com") }) }, sourcemap: "linked" });
for (const r of [worker, web]) if (!r.success) { for (const l of r.logs) console.error(l); process.exit(1); }
// the page shell names its icons; the drawings come from web/components/icons.ts
await Bun.write("public/index.html", shell.replace('name="build" content=""', `name="build" content="${build}"`));
await Bun.write("public/app.css", css);
await cp("web/landing/landing.css", "public/landing.css");
await cp("web/blog/blog.css", "public/blog.css");
// what a browser needs to install the site as an app: the manifest and the icons, and robots.txt (always served, src/index.ts)
const manifest = await Bun.file("web/manifest.webmanifest").text();
await Bun.write("public/manifest.webmanifest", STAGING ? markedManifest(manifest) : manifest);
await cp("web/robots.txt", "public/robots.txt");
await cp("web/icons", "public/icons", { recursive: true });
if (STAGING) await cp("web/icons-staging", "public/icons", { recursive: true }); // the same names on violet (src/mark.ts)
// the Method pages: docs/guide/<lang>/*.md with the numbers of the code filled in, served as /docs/<lang>/<page>.md
const docs = await writeDocs({ src: "docs/guide", out: "public/docs", vars: docVars() });
console.log(`docs: ${Object.entries(docs).map(([l, d]) => `${d.length} ${l}`).join(", ")}`);
// the blog: docs/blog/<lang>/*.md made into HTML (src/blog.ts), in the landing page's bar and footer
// the yearly reports' figures, newest first; one that is not public yet is left out of the real site (config.YEARS_OPEN)
const allYears = await Promise.all([...new Bun.Glob("*.json").scanSync("docs/report")].sort().reverse().map(async (f) => JSON.parse(await Bun.file(`docs/report/${f}`).text()) as Year));
const years = shownYears(allYears, STAGING);
for (const y of allYears) if (!years.includes(y)) for (const l of ["", "-zh"]) await rm(`public/icons/share-${y.year}${l}.png`, { force: true });
const landingTpl = withIcons(await Bun.file("web/landing/index.html").text());
const posts: Posts = { en: toPosts(await readDocs("docs/blog/en", docVars())), zh: toPosts(await readDocs("docs/blog/zh", docVars())) };
const plainTpl = await Bun.file("web/blog/index.html").text();
for (const [f, text] of Object.entries(blogFiles(plainTpl, landingTpl, posts, yearListed(years)))) await Bun.write(`public/blog/${f}`, text);
if (existsSync("docs/blog/img")) await cp("docs/blog/img", "public/blog/img", { recursive: true });
console.log(`blog: ${posts.en.length} en, ${posts.zh.length} zh`);
// the terms and the privacy policy: docs/legal/<lang>/*.md in the same frame (src/legal.ts)
const legal: Legal = { en: await readDocs("docs/legal/en", docVars()), zh: await readDocs("docs/legal/zh", docVars()) };
for (const [f, text] of Object.entries(legalFiles(plainTpl, landingTpl, legal))) await Bun.write(`public/legal/${f}`, text);
// what Pro costs (src/pricing.ts): the frame, the Worker fills it in
for (const [f, text] of Object.entries(pricingFiles(plainTpl, landingTpl))) await Bun.write(`public/pricing/${f}`, text);
// the page for an address that names nothing (src/lost.ts)
for (const [f, text] of Object.entries(lostFiles(plainTpl, landingTpl))) await Bun.write(`public/lost/${f}`, text);
// the User Manual once more as plain pages (src/manual.ts)
const manual: Manual = { en: await readDocs("docs/guide/en", docVars()), zh: await readDocs("docs/guide/zh", docVars()) };
for (const [f, text] of Object.entries(manualFiles(plainTpl, landingTpl, manual))) await Bun.write(`public/manual/${f}`, text);
// the yearly report (src/yearpage.ts)
for (const [f, text] of Object.entries(yearFiles(plainTpl, landingTpl, years))) await Bun.write(`public/report/${f}`, text);
// the plain pages made from the scan's data, filled in below: the track record and the weekly reports, linking the keywords that have a page
let reports: Report[] = [];
const hasPage = new Set<string>();
// Inter, the one typeface of the site, served from here so no page waits on another host
await cp("node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2", "public/inter.woff2");
console.log(`version: ${build}`);
for (const o of [...worker.outputs, ...web.outputs]) console.log(o.path.replace(process.cwd() + "/", ""), `${(o.size / 1024).toFixed(1)} KB`);

if (existsSync(join(data, "index"))) {
  await cp(join(data, "index"), "public/data/index", { recursive: true });
  if (existsSync(join(data, "runs"))) await cp(join(data, "runs"), "public/data/runs", { recursive: true });
  const days = existsSync(join(data, "runs")) ? await readdir(join(data, "runs")) : [];
  console.log(`data: ${days.length} day(s) from ${data}`);

  // alerts (the feed, /feed.xml), every term of every day as one CSV, and the name list of the instant check
  const read = async <T>(f: string, fallback: T) => (existsSync(join(data, f)) ? (JSON.parse(await Bun.file(join(data, f)).text()) as T) : fallback);
  const dayData = (await Promise.all(days.sort().map((d) => read<DayData | null>(`runs/${d}/day.json`, null)))).filter((d): d is DayData => !!d);
  await Bun.write("public/data/feed.json", JSON.stringify(feedAlerts(dayData)));
  const V: Record<string, string> = { G: "GO", W: "WATCH", S: "SKIP" };
  const rows = Object.entries(await read<TermIndex>("index/terms.json", {})).flatMap(([t, byDay]) =>
    Object.entries(byDay).sort().map(([d, [n, users, leader, big, v, score, rule = 1]]) => [t, d, n, users, leader, big, V[v] ?? v, score, rule]));
  await Bun.write("public/data/export/terms.csv", csv([["term", "day", "entrants", "entrant_users", "leader_users", "n_10k_plus", "verdict", "score", "rule"], ...rows] as unknown as string[][]));
  const snapDay = existsSync(join(data, "snap/LATEST")) ? (await Bun.file(join(data, "snap/LATEST")).text()).trim() : "";
  const snap = snapDay && existsSync(join(data, `snap/${snapDay}.txt`)) ? parseSnapshot(await Bun.file(join(data, `snap/${snapDay}.txt`)).text()) : new Map<string, string>();
  const catalog = new Map(Object.entries(await read<Record<string, CatalogItem>>("catalog/items.json", {})));
  const termIndex = await read<TermIndex>("index/terms.json", {});
  // each term's status and early score day by day, for the trend on its page (/term)
  const judged = await Promise.all(days.filter((d) => existsSync(join(data, `runs/${d}/judged.csv`))).map(async (d) => ({ day: d, csv: await Bun.file(join(data, `runs/${d}/judged.csv`)).text() })));
  await Bun.write("public/data/index/history.json", JSON.stringify(historyIndex(judged)));
  // every term of those days once, from the latest scan that judged it: the "All terms" scope of Explore
  await Bun.write("public/data/index/latest.csv", csv(latestRows(judged)));
  await Bun.write("public/data/weekly.json", JSON.stringify(weekly(dayData, termIndex)));
  await Bun.write("public/data/record.json", JSON.stringify(record(termIndex, dayData[dayData.length - 1]?.day ?? "")));
  // publishers over the whole store (the backfill and the re-reads under the catalog), only what is still listed
  const known = await knownItems(new DirStore(data), catalog);
  const listed = snap.size ? [...known.values()].filter((x) => snap.has(x.id)) : known.values();
  await Bun.write("public/data/devs.json", JSON.stringify(devIndex(listed, Date.now() / 1000)));
  // the whole store in one small file, which the side panel compares a person's own extensions with (src/listed.ts)
  if (snap.size) {
    await takeRemoved(data);
    const fresh = existsSync(join(data, `runs/${snapDay}/new.txt`)) ? (await Bun.file(join(data, `runs/${snapDay}/new.txt`)).text()).split("\n") : [];
    const f = listedFile(snapDay, snap.keys(), known, new Set(fresh.map((l) => l.slice(0, 32))), REMOVED);
    await Bun.write("public/data/listed.bin", f);
    console.log(`listed: ${(f.length / 1e6).toFixed(1)} MB`);
  }
  // the pages offered to search engines (/sitemap.xml): the terms whose latest scan wrote a brief, and the bigger extensions still listed
  const briefs = new Map(await Promise.all(days.map(async (d) => [d, await read<Record<string, Brief>>(`runs/${d}/briefs.json`, {})] as const)));
  const mapTerms = Object.entries(termIndex).map(([term, byDay]) => ({ term, day: Object.keys(byDay).sort().pop() ?? "" }))
    .filter(({ term, day }) => { const b = briefs.get(day)?.[term]; return !!b && termIndexed(b); });
  const mapItems = [...known.values()].filter((x) => itemListed(x) && (!snap.size || snap.has(x.id))).sort((a, b) => (b.users ?? 0) - (a.users ?? 0)).map((x) => x.id);
  for (const t of mapTerms) hasPage.add(t.term);
  reports = (await readReports(data)).all;
  const plain = [...manualUrls(manual), ...recordUrls(dayData[dayData.length - 1]?.day), ...weeklyUrls(reports), ...yearUrls(years), ...blogUrls(posts), ...legalUrls(legal)];
  await Bun.write("public/data/sitemap.xml", sitemap(mapTerms, mapItems, plain));
  console.log(`sitemap: ${mapTerms.length} terms, ${mapItems.length} extensions`);
  // the home page: platforms, what is rising, old needs left open and what moved on the latest scan
  const last = dayData[dayData.length - 1]?.day;
  if (last) {
    const st = new DirStore(data), seen = await readings(st, last);
    const home = today(last, snap.size ? [...known.values()].filter((x) => snap.has(x.id)) : known.values(), await read<Gap[]>(`runs/${last}/gaps.json`, []), seen.before, seen.now);
    await Bun.write("public/data/today.json", JSON.stringify(home));
    console.log(`today: ${home.platforms.length} platforms, ${home.rising.length} rising, ${home.open.length} open, ${home.up.length}+${home.down.length} moves of ${home.compared}`);
  } else await Bun.write("public/data/today.json", "null");
  // how the extensions with each term did, and the whole store to compare with (src/fate.ts)
  const tried = snap.size ? fates(Object.keys(termIndex), known, (id) => snap.has(id), Date.now() / 1000) : null;
  await Bun.write("public/data/index/fates.json", JSON.stringify(tried));
  // the extensions with many users and few ratings for that (src/few.ts)
  if (snap.size) {
    const few = fewFile([...known.values()].filter((x) => snap.has(x.id)));
    await Bun.write("public/data/index/few.json", JSON.stringify(few));
    console.log(`few ratings: ${countFew(few, FEW.first)} of ${Object.keys(few).length} kept`);
  }
  // how old the extensions are, for how many pages a day reading them again takes (src/reread.ts)
  await Bun.write("public/data/index/ages.json", JSON.stringify(snap.size ? agesOf([...snap.keys()].map((id) => known.get(id)?.created), Date.now() / 1000) : null));
  const shards = nameShards(snap, catalog, undefined, known);
  await Bun.write("public/data/names/gone.txt", snap.size ? goneNames(snap, known.values()) : "");
  for (const [k, text] of shards.entries()) await Bun.write(`public/data/names/${k}.txt`, text);
  // the names as they are written, for the name check: the words above are for the terms
  for (const [k, text] of fullNames([...snap].map(([id, slug]) => ({ id, users: known.get(id)?.users ?? null, name: known.get(id)?.name || slugName(slug) }))).entries()) await Bun.write(`public/data/names/full-${k}.txt`, text);
  // the new ones with their descriptions, for those that look like one on somebody's list (src/alike.ts)
  if (snap.size) {
    const since = Date.parse(snapDay) / 1000 - (ALIKE.top.days + 1) * 86400, here = [...snap].map(([id, slug]) => known.get(id) ?? { id, name: slugName(slug), users: null, created: null });
    const sums = await rawSummaries(new DirStore(data), new Set(here.filter((x) => (x.created ?? 0) >= since).map((x) => x.id))), late = lateFiles(here, (id) => sums.get(id), snapDay);
    for (const [k, rows] of late.entries()) await Bun.write(`public/data/names/late-${k}.json`, JSON.stringify(rows));
    console.log(`launched in ${ALIKE.top.days} days, with a description: ${late.flat().length}`);
  }
  await Bun.write("public/data/names/index.json", JSON.stringify({ day: snapDay, shards: snap.size ? shards.length : 0, full: snap.size ? NAMING.shards : 0, late: snap.size ? ALIKE.shards : 0, store: tried?.store }));
  console.log(`names: ${snap.size} from the snapshot of ${snapDay || "n/a"}; export: ${rows.length} term-days`);
} else {
  // no scan yet: the pages show "no runs yet"
  await mkdir("public/data/index", { recursive: true });
  await Bun.write("public/data/index/days.json", "{}");
  await Bun.write("public/data/index/terms.json", "{}");
  await Bun.write("public/data/index/history.json", "{}");
  await Bun.write("public/data/index/latest.csv", "term,day\n");
  await Bun.write("public/data/feed.json", "[]");
  await Bun.write("public/data/weekly.json", "null");
  await Bun.write("public/data/today.json", "null");
  await Bun.write("public/data/record.json", "null");
  await Bun.write("public/data/devs.json", "[]");
  await Bun.write("public/data/names/index.json", JSON.stringify({ day: "", shards: 0 }));
  console.log(`data: none found in ${data}`);
}

// the track record, the weekly reports and llms.txt as plain files (src/recordpage.ts, report.ts, llms.ts)
{
  const read = async <T>(f: string) => (existsSync(`public/data/${f}`) ? (JSON.parse(await Bun.file(`public/data/${f}`).text()) as T | null) : null);
  const has = (t: string) => hasPage.has(t);
  for (const [f, text] of Object.entries(recordFiles(plainTpl, landingTpl, await read<TrackRecord>("record.json"), await read<Payoff>("index/payoff.json"), has))) await Bun.write(`public/record/${f}`, text);
  for (const [f, text] of Object.entries(weeklyFiles(plainTpl, landingTpl, reports, has, yearListed(years)))) await Bun.write(`public/report/${f}`, text);
  await Bun.write("public/llms.txt", llmsText(manual.en, posts.en, reports, years));
  console.log(`plain pages: ${manual.en.length + manual.zh.length} manual, ${reports.length} weekly report(s)`);
}

// the landing page (/): its template with the latest scan's numbers written in (src/landing.ts)
const latest = JSON.parse(await Bun.file("public/data/today.json").text()) as Today | null;
const scans = JSON.parse(await Bun.file("public/data/index/days.json").text()) as Record<string, ScanMeta>;
// the extension's side panel as a page of the site (/panel/sidepanel.html?url=<address>): the landing page shows it in a frame,
// so what a visitor sees there is the panel's own code and style, not a picture of it
const panel = await Bun.build({ entrypoints: ["extension/src/panel.ts"], outdir: "public/panel", target: "browser", format: "esm", minify: true });
if (!panel.success) { for (const l of panel.logs) console.error(l); process.exit(1); }
for (const f of ["sidepanel.html", "panel.css"]) await Bun.write(`public/panel/${f}`, Bun.file(`extension/${f}`));
// the keywords that panel shows there: the landing page's made-up ones (src/sample.ts), as instant checks would answer
{
  const all = samples();
  const checks = all.map((x) => ({ term: x.term, day: SAMPLE_DAY, verdict: x.v, matched: x.brief.matched, counted: x.brief.matched, read: 0, failed: 0, partial: false, busy: false, brief: x.brief, gap: x.brief.gap }));
  const trend = Object.fromEntries(all.map((x) => [x.term, x.days.map((d) => ({ ...d, status: x.v.status }))]));
  await Bun.write("public/panel/sample.json", JSON.stringify({ day: SAMPLE_DAY, checks, trend }));
}
await Bun.write("public/panel/inter.woff2", Bun.file("node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2"));

{
  const landing = landingHtml(landingTpl, latest, scans);
  await Bun.write("public/landing.html", landing);
  await Bun.write("public/landing-zh.html", landingZh(landing));
}
