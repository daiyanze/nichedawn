/**
 * /agent: how to hand the scan to an AI agent. One prompt to paste into the agent (it adds the MCP server
 * itself and checks it), the same per app by hand, things to ask, and the server's tools as it lists them now.
 * The texts come from src/agent.ts, which the Worker also serves as /agent.md.
 */
import { asks, clients, installPrompt, mcpUrl, TOKEN } from "../../src/agent";
import { action, Html, isAbort, signal, toast } from "../../lean";
import { me } from "../lib/me";
import { ic } from "../components/icons";
import { kept, request, send, show, title } from "../lib/site";
import { Facts } from "../components/ui";

/** Copy the text of an element, and say so; where the browser gives no clipboard, select the text instead. */
async function copy(from: HTMLElement) {
  try {
    await navigator.clipboard.writeText(from.textContent ?? "");
    toast("Copied");
  } catch {
    getSelection()?.selectAllChildren(from);
    toast("Copy blocked: select the text and copy it");
  }
}

const Copy = () => <Html html={ic("copy")} />;

export default function agentPage() {
  const o = location.origin, closed = !!me.peek().mcpToken;
  // where the site asks for a login, the texts carry a token: a word in its place until one is made here
  const token = signal(closed ? TOKEN : "");
  const make = action(() => send<{ token: string }>("/api/account/token", { name: "AI agent" }, { clears: ["/api/account"] }), { done: (r) => { token.value = r.token; } });
  const list = clients(o, token.peek());
  const pick = signal(list.some((c) => c.id === kept.get("agentapp")) ? kept.get("agentapp")! : list[0]!.id);
  const chosen = () => clients(o, token.value).find((x) => x.id === pick.value)!;
  title("Agent");
  const install = <pre class="code" id="ainstall" translate="no">{() => installPrompt(o, token.value)}</pre> as HTMLElement;
  const conf = <pre class="code" id="aconf" translate="no">{() => chosen().text}</pre> as HTMLElement;
  const tools = signal<Tool[] | null | "failed">(null);
  show(
    <h1>Agent</h1>,
    <h2>Set up with one paste</h2>,
    <div class="card">
      <p>Paste this into Claude Code, Codex, Cursor or another agent. It adds the Nichedawn MCP server to itself and checks that it works.</p>
      {closed && (
        <p class="acts">
          {() => (token.value === TOKEN
            ? <><button type="button" class="primary" disabled={() => make.busy.value} onClick={() => make.run()}>Make a token</button><span class="meta small">It goes into the texts below. You can revoke it on your <a href="/account">account page</a></span></>
            : <span class="meta small">The texts below carry your new token. It is shown on this page only, until you leave it</span>)}
          {() => make.error.value && <span class="ferr" role="alert">{make.error.value}</span>}
        </p>
      )}
      {install}
      <p class="acts"><button type="button" class="primary" onClick={() => copy(install)}><Copy />Copy prompt</button><a class="btn" href="/agent.md" target="_blank">agent.md</a></p>
    </div>,
    <h2>Add it by hand</h2>,
    <div class="card">
      <div class="seg tabrow" role="group" aria-label="App">
        {list.map((c) => (
          <button type="button" aria-pressed={() => String(c.id === pick.value)} onClick={() => { pick.value = c.id; kept.set("agentapp", c.id); }}>{c.name}</button>
        ))}
      </div>
      <p class="meta small" id="awhere">
        {() => { const c = chosen(); return c.kind === "run" ? "Run in a terminal" : c.kind === "file" ? `Add to ${c.where}, next to any servers already there` : `In ${c.where}`; }}
      </p>
      {conf}
      <p class="acts">
        <button type="button" onClick={() => copy(conf)}><Copy />Copy</button>
        <span class="meta small"><Facts>{[<>Server <code translate="no">{mcpUrl(o)}</code></>, closed ? "Needs your token" : "No sign-in or key"]}</Facts></span>
      </p>
    </div>,
    <h2>What to ask</h2>,
    <div class="card">
      <ul class="asks">
        {asks(me.peek().off).map((a, i) => {
          const text = <span id={`ask${i}`} translate="no">{a}</span> as HTMLElement;
          return <li>{text}<button type="button" aria-label="Copy" title="Copy" onClick={() => copy(text)}><Copy /></button></li>;
        })}
      </ul>
    </div>,
    <h2>Tools</h2>,
    <div class="card scroll" id="atools">
      {() => {
        const ts = tools.value;
        if (ts === null) return <p class="meta">Loading…</p>;
        if (ts === "failed") return <p class="meta">Could not list the tools just now. <a href="/agent.md" target="_blank">agent.md</a> has them.</p>;
        return (
          <table>
            <thead><tr><th>tool</th><th>what it gives</th></tr></thead>
            <tbody>{ts.map((t) => <tr><td class="mono"><code>{t.name}</code></td><td translate="no">{t.description}</td></tr>)}</tbody>
          </table>
        );
      }}
    </div>,
  );
  listTools().then((ts) => (tools.value = ts), (e) => { if (!isAbort(e)) tools.value = "failed"; });
}

type Tool = { name: string; description: string };

/** The tools as the server lists them right now, so the page never falls behind it. */
async function listTools(): Promise<Tool[]> {
  const r = await request("/mcp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
  const ts = ((await r.json()) as { result?: { tools?: Tool[] } }).result?.tools ?? [];
  if (!ts.length) throw new Error(`HTTP ${r.status}`);
  return ts;
}
