import { createRequire } from "module";
const require = createRequire("/opt/node22/lib/node_modules/");
const { chromium } = require("playwright");
const ext = new URL(".", import.meta.url).pathname;
const ctx = await chromium.launchPersistentContext("/tmp/nichedawn-probe-profile", { executablePath: "/usr/bin/google-chrome", headless: false,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
for (const url of ["https://chromewebstore.google.com/search/claude", "https://github.com/"]) {
  const p = await ctx.newPage();
  const logs = []; p.on("console", (m) => logs.push(m.text()));
  try { await p.goto(url, { waitUntil: "load", timeout: 45000 }); } catch (e) { console.log("goto", url, String(e).slice(0,200)); }
  await p.waitForTimeout(4000);
  const attr = await p.evaluate(() => document.documentElement.getAttribute("data-probe")).catch((e) => "eval error " + e);
  console.log(url, "status title:", (await p.title()).slice(0,60), "| data-probe =", attr, "| logs:", logs.filter(l=>l.includes("PROBE")));
}
const sw = ctx.serviceWorkers(); console.log("ext pages:", ctx.pages().map(p=>p.url()));
await ctx.close();
