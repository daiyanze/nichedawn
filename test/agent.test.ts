import { expect, test } from "bun:test";
import { agentMarkdown, ASKS, clients, installPrompt } from "../src/agent";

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

test("agent.md has the prompt, every app, the tools and the asks", () => {
  const md = agentMarkdown(O, [{ name: "list_days", description: "The scanned days." }]);
  expect(md).toContain(installPrompt(O));
  for (const c of clients(O)) expect(md).toContain(`### ${c.name}`);
  expect(md).toContain("- `list_days`: The scanned days.");
  for (const a of ASKS) expect(md).toContain(a);
});
