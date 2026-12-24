/**
 * What an AI agent needs to use the scan: the text a person pastes into their agent so it adds the MCP server
 * itself, the same steps per app for doing it by hand, and things to ask once it is in. The /agent page shows
 * it with copy buttons; the Worker serves it as /agent.md, with the tool list, for an agent that reads a link.
 *
 * Every snippet is built from the site's own address, so a copy of the site hands out its own. Where the site asks for a
 * login, each carries the person's token too (made on /agent or the account page), or a word in its place.
 */
import type { Feature } from "./me";

/** One way to add the server: the app, where it goes, and what to run or paste. */
export interface Client {
  id: string;
  name: string;
  /** "run" is a command for a terminal; "file" is JSON or TOML to merge into the named file. */
  kind: "run" | "file" | "steps";
  where: string;
  text: string;
}

export const mcpUrl = (origin: string) => `${origin}/mcp`;
/** For an app that can only be given an address: the token is part of it. */
const appUrl = (origin: string, token: string) => mcpUrl(origin) + (token ? `?k=${token}` : "");

/** Stands in a snippet for a token that is not made yet. */
export const TOKEN = "YOUR_TOKEN";

/** `token`: what goes with every request; none where the site is open. */
export function clients(origin: string, token = ""): Client[] {
  const u = mcpUrl(origin), auth = `Bearer ${token}`, headers = token ? { headers: { Authorization: auth } } : {}, flag = token ? ` --header "Authorization: ${auth}"` : "";
  const json = (o: unknown) => JSON.stringify(o, null, 2);
  return [
    { id: "claude-code", name: "Claude Code", kind: "run", where: "Terminal", text: `claude mcp add --transport http --scope user nichedawn ${u}${flag}` },
    token
      ? { id: "codex", name: "Codex", kind: "file", where: "~/.codex/config.toml", text: `[mcp_servers.nichedawn]\nurl = "${u}"\nhttp_headers = { "Authorization" = "${auth}" }` }
      : { id: "codex", name: "Codex", kind: "run", where: "Terminal", text: `codex mcp add nichedawn --url ${u}` },
    { id: "cursor", name: "Cursor", kind: "file", where: "~/.cursor/mcp.json", text: json({ mcpServers: { nichedawn: { url: u, ...headers } } }) },
    { id: "vscode", name: "VS Code", kind: "file", where: ".vscode/mcp.json", text: json({ servers: { nichedawn: { type: "http", url: u, ...headers } } }) },
    { id: "gemini", name: "Gemini CLI", kind: "run", where: "Terminal", text: `gemini mcp add --transport http${flag} nichedawn ${u}` },
    { id: "windsurf", name: "Windsurf", kind: "file", where: "~/.codeium/windsurf/mcp_config.json", text: json({ mcpServers: { nichedawn: { serverUrl: u, ...headers } } }) },
    { id: "claude-app", name: "Claude app", kind: "steps", where: "claude.ai or Claude desktop", text: `Settings > Connectors > Add custom connector\nName: Nichedawn\nURL: ${appUrl(origin, token)}` },
  ];
}

/** The one paste: the agent works out which app it runs in, adds the server and proves it works. */
export function installPrompt(origin: string, token = ""): string {
  const u = mcpUrl(origin);
  const how = clients(origin, token).map((c) =>
    c.kind === "run" ? `   - ${c.name}: run \`${c.text}\``
      : c.kind === "file" ? `   - ${c.name}: merge ${c.text.startsWith("{") ? JSON.stringify(JSON.parse(c.text)) : c.text.replaceAll("\n", " \\n ")} into ${c.where}, keeping the servers already there`
      : `   - ${c.name}: you cannot add it yourself. Tell me to open Settings > Connectors > Add custom connector and paste ${appUrl(origin, token)}`);
  return `Add the Nichedawn MCP server to this app for me, then check that it works.

Server
- Name: nichedawn
- URL: ${u}
- Transport: Streamable HTTP. ${token ? `Every request carries the header "Authorization: Bearer ${token}"${token === TOKEN ? `. If that still says ${TOKEN}, ask me for the token: I make it on ${origin}/app/account` : ". Keep that token out of files that are shared or committed"}` : "No sign-in, no API key, nothing to install"}.

Steps
1. Work out which app you are running in, and add the server the way that app does it:
${how.join("\n")}
   - Any other app: use its way of adding a remote (HTTP) MCP server, with the name${token ? ", URL and header" : " and URL"} above.
2. If you can run commands, check the URL answers:
   curl -s -X POST ${u} -H 'Content-Type: application/json'${token ? ` -H 'Authorization: Bearer ${token}'` : ""} -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
3. If the app has to be restarted or reloaded before the new tools show, tell me.
4. Once the nichedawn tools are there, call list_days and tell me the latest scan day and its top term.

About it: Nichedawn scans the Chrome Web Store every day for search terms that are just starting, and calls each one GO (build now), WATCH (look by hand) or SKIP. It also keeps every extension's user counts. Guide: ${origin}/agent.md`;
}

/** Things worth asking once the server is in, from the quick to the whole build. */
const ASK: [needs: Feature, text: string][] = [
  ["reports", "Use nichedawn: what should I build this week? Give me the top three terms and why."],
  ["check", "Use nichedawn to check the term \"gemini export\". Is it worth building, and who is there already?"],
  ["term", "Get the nichedawn brief for the best GO term today and build a first version of the extension from its prompt."],
  ["lists", "With nichedawn, list extensions created this month that already have 1,000+ users."],
  ["lists", "Which big extensions left the Chrome Web Store this week? Use nichedawn and tell me who could take their users."],
];
/** Without those that need a tool that is stopped (switches.ts). */
export const asks = (off: readonly Feature[] = []): string[] => ASK.filter(([f]) => !off.includes(f)).map(([, text]) => text);

/** /agent.md: the same guide as plain Markdown, for an agent given only a link. */
export function agentMarkdown(origin: string, tools: { name: string; description: string }[], token = "", off: readonly Feature[] = []): string {
  const fence = (lang: string, s: string) => "```" + lang + "\n" + s + "\n```";
  const ways = clients(origin, token).map((c) => `### ${c.name}\n\n${c.kind === "file" ? `In \`${c.where}\`:\n\n${fence(c.text.startsWith("{") ? "json" : "toml", c.text)}` : c.kind === "run" ? fence("sh", c.text) : `In ${c.where}:\n\n${fence("", c.text)}`}`);
  return `# Nichedawn for AI agents

Nichedawn scans the Chrome Web Store every day for search terms that are just starting, and calls each one GO (build now), WATCH (look by hand) or SKIP. Its MCP server lets an agent read the scan${off.includes("check") ? "" : ", check any term"}${off.includes("extension") && off.includes("search") ? "" : ", look up any extension"}.

- URL: ${mcpUrl(origin)}
- Transport: Streamable HTTP (one JSON answer per POST). ${token ? `Every request needs a personal token: log in on ${origin}/app/account to make one` : "No sign-in, no API key"}.
- Limit: 60 requests a minute${off.includes("check") ? "" : ", 10 term checks a minute"}.

## Install it yourself (for agents)

${installPrompt(origin, token)}

## Add it by hand

${ways.join("\n\n")}

## Tools

${tools.map((t) => `- \`${t.name}\`: ${t.description}`).join("\n")}

## What to ask

${asks(off).map((a) => `- ${a}`).join("\n")}
`;
}
