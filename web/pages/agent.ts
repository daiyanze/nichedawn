/**
 * /agent: how to hand the scan to an AI agent. One prompt to paste into the agent (it adds the MCP server
 * itself and checks it), the same per app by hand, things to ask, and the server's tools as it lists them now.
 * The texts come from src/agent.ts, which the Worker also serves as /agent.md.
 */
import { ASKS, clients, installPrompt, mcpUrl } from "../../src/agent";
import { toast } from "../../lean";
import { ic } from "../components/icons";
import { app, esc, kept, title } from "../lib/site";
import { facts } from "../components/ui";

/** Copy text, and say so; where the browser gives no clipboard, select the text it came from. */
async function copy(text: string, from?: HTMLElement | null) {
  try {
    await navigator.clipboard.writeText(text);
    toast("Copied");
  } catch {
    if (from) getSelection()?.selectAllChildren(from);
    toast("Copy blocked: select the text and copy it");
  }
}

export default function agentPage() {
  const o = location.origin, list = clients(o);
  let pick = kept.get("agentapp") ?? "";
  if (!list.some((c) => c.id === pick)) pick = list[0]!.id;
  title("Agent");
  app.innerHTML = `<h1>Agent</h1>
<h2>Set up with one paste</h2>
<div class="card"><p>Paste this into Claude Code, Codex, Cursor or another agent. It adds the Nichedawn MCP server to itself and checks that it works.</p>
<pre class="code" id="ainstall" translate="no">${esc(installPrompt(o))}</pre>
<p class="acts"><button type="button" class="primary" data-copy="#ainstall">${ic("copy")}Copy prompt</button><a class="btn" href="/agent.md" target="_blank">agent.md</a></p></div>
<h2>Add it by hand</h2>
<div class="card"><div class="seg" role="group" aria-label="App">${list.map((c) => `<button type="button" data-app="${c.id}" aria-pressed="${c.id === pick}">${esc(c.name)}</button>`).join("")}</div>
<p class="meta small" id="awhere"></p>
<pre class="code" id="aconf" translate="no"></pre>
<p class="acts"><button type="button" data-copy="#aconf">${ic("copy")}Copy</button><span class="meta small">${facts([`Server <code translate="no">${esc(mcpUrl(o))}</code>`, "No sign-in or key"])}</span></p></div>
<h2>What to ask</h2>
<div class="card"><ul class="asks">${ASKS.map((a, i) => `<li><span id="ask${i}" translate="no">${esc(a)}</span><button type="button" data-copy="#ask${i}" aria-label="Copy" title="Copy">${ic("copy")}</button></li>`).join("")}</ul></div>
<h2>Tools</h2>
<div class="card scroll" id="atools"><p class="meta">Loading…</p></div>`;

  const where = document.getElementById("awhere")!, conf = document.getElementById("aconf")!;
  const show = () => {
    const c = list.find((x) => x.id === pick)!;
    where.textContent = c.kind === "run" ? `Run in a terminal` : c.kind === "file" ? `Add to ${c.where}, next to any servers already there` : `In ${c.where}`;
    conf.textContent = c.text;
    app.querySelectorAll<HTMLButtonElement>("[data-app]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.app === pick)));
  };
  show();
  app.querySelectorAll<HTMLButtonElement>("[data-app]").forEach((b) => (b.onclick = () => {
    pick = b.dataset.app!;
    kept.set("agentapp", pick);
    show();
  }));
  app.querySelectorAll<HTMLButtonElement>("[data-copy]").forEach((b) => (b.onclick = () => {
    const el = app.querySelector<HTMLElement>(b.dataset.copy!);
    if (el) void copy(el.textContent ?? "", el);
  }));
  void tools();
}

/** The tools as the server lists them right now, so the page never falls behind it. */
async function tools() {
  const box = document.getElementById("atools");
  try {
    const r = await fetch("/mcp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
    const ts = ((await r.json()) as { result?: { tools?: { name: string; description: string }[] } }).result?.tools ?? [];
    if (!ts.length) throw new Error(`HTTP ${r.status}`);
    if (!box?.isConnected) return;
    box.innerHTML = `<table><thead><tr><th>tool</th><th>what it gives</th></tr></thead><tbody>${ts.map((t) => `<tr><td class="mono"><code>${esc(t.name)}</code></td><td translate="no">${esc(t.description)}</td></tr>`).join("")}</tbody></table>`;
  } catch {
    if (box?.isConnected) box.innerHTML = `<p class="meta">Could not list the tools just now. <a href="/agent.md" target="_blank">agent.md</a> has them.</p>`;
  }
}
