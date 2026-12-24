import { expect, test } from "bun:test";
import { agentMarkdown, asks, clients, installPrompt } from "../src/agent";

const O = "https://nichedawn.example.dev";

test("every way to add the server points at this site's own /mcp", () => {
  for (const c of clients(O)) expect(c.text, c.id).toContain(`${O}/mcp`);
  expect(installPrompt(O)).toContain(`${O}/mcp`);
  expect(installPrompt("https://other.example")).not.toContain(O);
});

test("the config files are JSON an app can read", () => {
  for (const c of clients(O).filter((c) => c.kind === "file")) expect(() => JSON.parse(c.text), c.id).not.toThrow();
  const cursor = JSON.parse(clients(O).find((c) => c.id === "cursor")!.text);
  expect(cursor.mcpServers.nichedawn.url).toBe(`${O}/mcp`);
  const vscode = JSON.parse(clients(O).find((c) => c.id === "vscode")!.text);
  expect(vscode.servers.nichedawn).toEqual({ type: "http", url: `${O}/mcp` });
});

test("the paste names every app it knows and ends with a check the person can see", () => {
  const p = installPrompt(O);
  for (const c of clients(O)) expect(p).toContain(c.name);
  expect(p).toContain("call list_days");
  expect(p).toContain("tools/list");
});

test("where the site needs a login, every way carries the token", () => {
  const list = clients(O, "nd_abc");
  for (const c of list) expect(c.text, c.id).toContain(c.id === "claude-app" ? `${O}/mcp?k=nd_abc` : "Bearer nd_abc");
  for (const c of list.filter((c) => c.text.startsWith("{"))) expect(() => JSON.parse(c.text), c.id).not.toThrow();
  expect(Bun.TOML.parse(list.find((c) => c.id === "codex")!.text)).toEqual({ mcp_servers: { nichedawn: { url: `${O}/mcp`, http_headers: { Authorization: "Bearer nd_abc" } } } });
  expect(installPrompt(O, "nd_abc")).toContain("-H 'Authorization: Bearer nd_abc'");
  expect(installPrompt(O, "nd_abc")).not.toContain("No sign-in");
  expect(agentMarkdown(O, [], "YOUR_TOKEN")).toContain("/app/account");
  for (const c of clients(O)) expect(c.text, c.id).not.toContain("Bearer");
});

test("agent.md has the prompt, every app, the tools and the asks", () => {
  const md = agentMarkdown(O, [{ name: "list_days", description: "The scanned days." }]);
  expect(md).toContain(installPrompt(O));
  for (const c of clients(O)) expect(md).toContain(`### ${c.name}`);
  expect(md).toContain("- `list_days`: The scanned days.");
  for (const a of asks()) expect(md).toContain(a);
});
