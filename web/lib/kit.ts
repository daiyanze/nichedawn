/**
 * The starter kit of a term: a folder a person can load into Chrome as it is and hand to a coding agent.
 * Made from the brief with fixed templates (no language model), and packed into a .zip in the browser.
 * No DOM in this file, so it can be tested.
 */
import { prototypePrompt, type Brief } from "../../src/brief";

export interface KitFile { name: string; text: string }

const titleCase = (s: string) => s.replace(/(^|[\s-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
const clip = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n - 1).trimEnd() + "…");
export const kitSlug = (term: string) => term.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "extension";

/** A working name for the listing: the term itself, title-cased, within the store's 75 characters. */
export const kitName = (b: Brief) => clip(titleCase(b.term), 75);
/** A working summary within the store's 132 characters. A draft to rewrite, not a claim about features. */
export const kitSummary = (b: Brief) => clip(`${titleCase(b.term)}${b.host && !b.term.includes(b.host) ? ` for ${titleCase(b.host)}` : ""}: [say in one line what it does for the person who searched this].`, 132);

export function starterKit(b: Brief): KitFile[] {
  const name = kitName(b), summary = kitSummary(b);
  const manifest = {
    manifest_version: 3, name, version: "0.1.0", description: summary,
    action: { default_title: name, default_popup: "popup.html" },
    background: { service_worker: "background.js" },
    permissions: ["activeTab", "storage"],
  };
  const rivals = b.rivals.map((r) => `- ${r.name}: ${r.users.toLocaleString("en-US")} users`).join("\n") || "- Nobody yet.";
  return [
    { name: "manifest.json", text: JSON.stringify(manifest, null, 2) + "\n" },
    { name: "popup.html", text: `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>${name.replace(/[<&]/g, "")}</title>
<style>body{font:14px/1.4 system-ui,sans-serif;margin:12px;min-width:240px}h1{font-size:15px;margin:0 0 6px}p{margin:0;color:#555}</style></head>
<body><h1 id="name"></h1><p>Nothing here yet. Run PROMPT.md through your coding agent to build the first version.</p>
<script src="popup.js"></script></body>
</html>
` },
    { name: "popup.js", text: `// The popup. Replace this with the real feature.\ndocument.getElementById("name").textContent = chrome.runtime.getManifest().name;\n` },
    { name: "background.js", text: `// Service worker (Manifest V3). Keep it small: it is stopped when idle, so keep state in chrome.storage.\nchrome.runtime.onInstalled.addListener(() => {\n  console.log("installed");\n});\n` },
    { name: "PROMPT.md", text: `<!-- Paste this into Claude Code, Cursor or another coding agent, opened in this folder. Fill in "What makes mine different" first. -->\n\nThis folder already holds a loadable Manifest V3 skeleton (manifest.json, popup, background.js). Build on it.\n\n${prototypePrompt(b)}` },
    { name: "STORE.md", text: `# Store listing (draft)

Drafts made from the term, to rewrite once the extension does something. Nothing here was checked against the store's policies.

## Name (75 characters at most)
${name}

## Summary (132 characters at most)
${summary}

## Description
What it does, in the first two lines, for someone who searched "${b.term}".

- [feature 1]
- [feature 2]

## Single purpose
[One sentence: the one thing this extension does.]

## Permission justifications
- activeTab: [why it needs the page the person is on, only after they click the icon]
- storage: keeps the person's settings in the browser.

## Extensions already there (${b.matched} with the term in the name)
${rivals}
${b.weak.length ? `\n## What they leave open\n${b.weak.map((w) => `- ${w}`).join("\n")}\n` : ""}` },
    { name: "README.md", text: `# ${name}

Starter kit for the Chrome Web Store term "${b.term}", from Nichedawn.${b.days_left ? ` About ${b.days_left} ${b.days_left === 1 ? "day is" : "days are"} left before it is too old for Build now.` : ""}

## Start
1. Open \`chrome://extensions\`, switch on Developer mode, choose "Load unpacked" and pick this folder. The icon and an empty popup appear.
2. Open this folder in your coding agent and run \`PROMPT.md\`. Write what makes yours different first.
3. Reload the extension on \`chrome://extensions\` after each change.

## Before publishing
- [ ] Icons at 16, 48 and 128 px, named in manifest.json
- [ ] One or more screenshots at 1280x800
- [ ] Listing text from STORE.md, rewritten to match what the extension does
- [ ] Privacy fields in the developer dashboard, and a privacy statement that matches the code
- [ ] Every permission in manifest.json is used and justified
${b.flags.length ? `\n## Careful\n${b.flags.map((f) => `- ${f}`).join("\n")}\n` : ""}` },
  ];
}

// ---------------------------------------------------------------- zip

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
export function crc32(d: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A .zip of text files, stored without compression (the files are tiny). `dir` is the folder they sit in. */
export function zipStore(files: KitFile[], dir: string, when = new Date()): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);
  const date = ((Math.max(1980, when.getFullYear()) - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  const parts: Uint8Array[] = [], central: Uint8Array[] = [];
  let offset = 0;
  const head = (sig: number, size: number) => { const b = new Uint8Array(size), v = new DataView(b.buffer); v.setUint32(0, sig, true); return { b, v }; };
  for (const f of files) {
    const name = enc.encode(`${dir}/${f.name}`), data = enc.encode(f.text), crc = crc32(data);
    const l = head(0x04034b50, 30);
    l.v.setUint16(4, 20, true); l.v.setUint16(6, 0x0800, true); l.v.setUint16(10, time, true); l.v.setUint16(12, date, true);
    l.v.setUint32(14, crc, true); l.v.setUint32(18, data.length, true); l.v.setUint32(22, data.length, true); l.v.setUint16(26, name.length, true);
    const c = head(0x02014b50, 46);
    c.v.setUint16(4, 20, true); c.v.setUint16(6, 20, true); c.v.setUint16(8, 0x0800, true); c.v.setUint16(12, time, true); c.v.setUint16(14, date, true);
    c.v.setUint32(16, crc, true); c.v.setUint32(20, data.length, true); c.v.setUint32(24, data.length, true); c.v.setUint16(28, name.length, true); c.v.setUint32(42, offset, true);
    parts.push(l.b, name, data);
    central.push(c.b, name);
    offset += 30 + name.length + data.length;
  }
  const csize = central.reduce((a, p) => a + p.length, 0);
  const e = head(0x06054b50, 22);
  e.v.setUint16(8, files.length, true); e.v.setUint16(10, files.length, true); e.v.setUint32(12, csize, true); e.v.setUint32(16, offset, true);
  const out = new Uint8Array(offset + csize + 22);
  let at = 0;
  for (const p of [...parts, ...central, e.b]) { out.set(p, at); at += p.length; }
  return out;
}
