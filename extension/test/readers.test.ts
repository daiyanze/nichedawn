// Which installed extensions can read a website, from what Chrome 159 says of them in English and in Chinese.
import { expect, test } from "bun:test";
import { readersOf, takesIn, type Said } from "../src/installed";

const H = "nichedawn-host.example";
const EN: Said = { all: "Read and change all your data on all websites", some: "Read and change your data on a number of websites", one: `Read and change your data on ${H}`, under: `Read and change your data on all ${H} sites` };
const ZH: Said = { all: "读取和更改您在所有网站上的所有数据", some: "读取和更改您在一些网站上的数据", one: `读取和更改您在 ${H} 上的数据`, under: `读取和更改您在 所有${H}网站 上的数据` };
const x = (name: string, says: string[] = [], hosts: string[] = []) => ({ id: name, name, hosts, says });
const names = (r: ReturnType<typeof readersOf>) => [r.here, r.all, r.some].map((l) => l.map((i) => i.name)).concat([[String(r.not)]]);

test("host patterns", () => {
  const on = (p: string) => takesIn(p, "mail.google.com");
  expect(["<all_urls>", "*://*/*", "https://mail.google.com/*", "https://*.google.com/*", "*://*.mail.google.com/*"].map(on)).toEqual(Array(5).fill(true));
  expect(["https://google.com/*", "https://notmail.google.com/*", "https://*.oogle.com/*", "file:///*"].map(on)).toEqual(Array(4).fill(false));
});

test("content scripts are only in Chrome's texts, in its own language", () => {
  const list = (all: string, some: string, texts: string[]) => [x("wide", [all]), x("many", [some]), ...texts.map((t, i) => x(`t${i}`, [t])), x("plain", ["Manage your downloads"])];
  const en = list(EN.all, EN.some, ["Read and change your data on all example.org sites and github.com", "Read and change your data on a.org, api.x.com, and github.com", "Read and change your data on all github.com sites", "Read and change your data on gist.github.com", "Read and change your data on github.com.evil.org"]);
  expect(names(readersOf(en, "github.com", EN))).toEqual([["t0", "t1", "t2"], ["wide"], ["many"], ["3"]]);
  const zh = list(ZH.all, ZH.some, ["读取和更改您在所有example.org网站和github.com上的数据", "读取和更改您在a.org、api.x.com和github.com上的数据", "读取和更改您在 所有github.com网站 上的数据", "读取和更改您在 gist.github.com 上的数据"]);
  expect(names(readersOf(zh, "github.com", ZH))).toEqual([["t0", "t1", "t2"], ["wide"], ["many"], ["2"]]);
});

test("a name covers its subdomains only where Chrome says all of its sites", () => {
  const list = [x("one", ["Read and change your data on google.com"]), x("all", ["Read and change your data on all google.com sites"]), x("www", ["Read and change your data on www.mail.google.com"])];
  expect(names(readersOf(list, "mail.google.com", EN))).toEqual([["all", "www"], [], [], ["1"]]);
});

test("host permissions count without a text", () => {
  expect(names(readersOf([x("a", [], ["https://*.github.com/*"]), x("b", [], ["https://*/*"]), x("c")], "github.com", EN))).toEqual([["a"], ["b"], [], ["1"]]);
});
