/**
 * The build-time half of pages.ts: reads a pages folder and writes the routes module the app imports.
 * Runs in Bun or Node (not in the browser).
 *
 *   bun lean/fsroutes.ts web/pages web/routes.gen.ts     write it (the build does this before bundling)
 *
 * Order: at each level, a fixed name comes before [param], which comes before [...rest], so /day/latest.ts
 * wins over /day/[day].ts whatever the file names sort to.
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, dirname, sep } from "node:path";

/** The route pattern of a page file (path inside the pages folder, with .ts), or null when it is not a page. */
export function routeOf(file: string): string | null {
  const parts = file.replace(/\\/g, "/").replace(/\.tsx?$/, "").split("/");
  if (parts.some((p) => p.startsWith("_") || p.startsWith(".")) || /\.(test|spec|d)$/.test(parts[parts.length - 1])) return null;
  if (parts[parts.length - 1] === "index") parts.pop();
  const segs = parts.map((p) => {
    const rest = p.match(/^\[\.\.\.(\w+)\]$/);
    if (rest) return `:${rest[1]}(.*)`;
    const param = p.match(/^\[(\w+)\]$/);
    if (param) return `:${param[1]}`;
    if (/[[\]]/.test(p)) throw new Error(`${file}: a name in brackets is [name] or [...name]`);
    return p;
  });
  return "/" + segs.join("/");
}

/** 0 a fixed name, 1 a :param, 2 a :rest(.*). */
const kind = (seg: string) => (seg.endsWith("(.*)") ? 2 : seg.startsWith(":") ? 1 : 0);

/** Fixed names first at every level, then params, then catch-alls; shorter paths before longer ones among equals. */
export function sortRoutes<T extends { route: string }>(list: T[]): T[] {
  const key = (r: string) => r.split("/").slice(1).filter(Boolean);
  return [...list].sort((a, b) => {
    const x = key(a.route), y = key(b.route);
    for (let i = 0; i < Math.min(x.length, y.length); i++) {
      const d = kind(x[i]) - kind(y[i]);
      if (d) return d;
      if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
    }
    // a catch-all at the end of the shorter one goes last
    return x.length - y.length;
  });
}

/** The routes module for these page files (paths inside the pages folder), importing them from pagesImport. */
export function routesModule(files: string[], pagesImport: string, leanImport: string): string {
  const seen = new Map<string, string>();
  const pages = sortRoutes(files.flatMap((file) => {
    const route = routeOf(file);
    if (route === null) return [];
    if (seen.has(route)) throw new Error(`${file} and ${seen.get(route)} are both ${route}`);
    seen.set(route, file);
    return [{ route, file: file.replace(/\\/g, "/").replace(/\.tsx?$/, "") }];
  }));
  const lines = pages.map((p) => `  [${JSON.stringify(p.route)}, pageRoute(() => import(${JSON.stringify(`${pagesImport}/${p.file}`)}))],`);
  return `// Made by lean/fsroutes.ts from the files in ${pagesImport.replace(/^\.\//, "")}/: do not edit. The build writes it again.
import { pageRoute, type RouteEntry } from "${leanImport}";
import { hot } from "${leanImport}/hot";

export const routes: [string, RouteEntry][] = [
${lines.join("\n")}
];

// the dev server only (lean/hot.ts): a saved page is drawn again in place. The build drops it
if (import.meta.hot) {
  import.meta.hot.accept();
  void hot(import.meta.hot.data, routes);
}
`;
}

async function walk(dir: string, root = dir): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p, root)));
    else if (/\.tsx?$/.test(e.name)) out.push(relative(root, p).split(sep).join("/"));
  }
  return out.sort();
}

const rel = (from: string, to: string) => {
  const r = relative(from, to).split(sep).join("/");
  return r.startsWith(".") ? r : `./${r}`;
};

/** The patterns of the pages in pagesDir, for a server that has to know which addresses are pages. */
export async function patterns(pagesDir: string): Promise<string[]> {
  return sortRoutes((await walk(pagesDir)).flatMap((f) => { const route = routeOf(f); return route === null ? [] : [{ route }]; })).map((r) => r.route);
}

/** The module text for pagesDir as it is now, for outFile. leanDir: where lean/ is. */
export async function buildRoutes(pagesDir: string, outFile: string, leanDir = join(dirname(new URL(import.meta.url).pathname))) {
  return routesModule(await walk(pagesDir), rel(dirname(outFile), pagesDir), rel(dirname(outFile), leanDir));
}

/** Writes outFile when it changed; true when it did. */
export async function writeRoutes(pagesDir: string, outFile: string, leanDir?: string) {
  const next = await buildRoutes(pagesDir, outFile, leanDir);
  const now = await readFile(outFile, "utf8").catch(() => "");
  if (now === next) return false;
  await writeFile(outFile, next);
  return true;
}

if ((import.meta as { main?: boolean }).main) {
  const [pages, out] = process.argv.slice(2);
  if (!pages || !out) { console.error("usage: bun lean/fsroutes.ts <pages folder> <routes file>"); process.exit(1); }
  console.log(`${out}: ${(await writeRoutes(pages, out)) ? "written" : "up to date"}`);
}
