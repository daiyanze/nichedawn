/** Where the scan keeps its files: a folder (the data repository's checkout in GitHub Actions). */
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";

export interface Store {
  getText(key: string): Promise<string | null>;
  putText(key: string, text: string, contentType?: string): Promise<void>;
  list(prefix: string): Promise<string[]>;
  delete(keys: string[]): Promise<void>;
}

export class DirStore implements Store {
  constructor(private root: string) {}
  private p = (k: string) => join(this.root, ...k.split("/"));
  async getText(k: string) {
    try {
      return await readFile(this.p(k), "utf8");
    } catch {
      return null;
    }
  }
  async putText(k: string, t: string) {
    await mkdir(dirname(this.p(k)), { recursive: true });
    await writeFile(this.p(k), t);
  }
  async list(prefix: string) {
    const out: string[] = [];
    const walk = async (d: string) => {
      for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) {
        const f = join(d, e.name);
        if (e.isDirectory()) {
          if (e.name !== ".git") await walk(f);
        } else out.push(relative(this.root, f).split("\\").join("/"));
      }
    };
    await walk(this.root);
    return out.filter((k) => k.startsWith(prefix)).sort();
  }
  async delete(keys: string[]) {
    for (const k of keys) await rm(this.p(k), { force: true });
  }
}

export async function getJson<T>(s: Store, key: string, fallback: T): Promise<T> {
  const t = await s.getText(key);
  return t ? (JSON.parse(t) as T) : fallback;
}

export async function putJson(s: Store, key: string, v: unknown) {
  await s.putText(key, JSON.stringify(v), "application/json");
}
