/**
 * A small MCP server over HTTP (POST /mcp, one JSON response per request, no session), so an AI
 * assistant can read the scan: the days, one day's GO/WATCH terms and openings, a term's history,
 * the alerts, and the instant check. It implements initialize, ping, tools/list and tools/call.
 */
export interface Tool {
  name: string;
  description: string;
  inputSchema: { type: "object"; properties: Record<string, unknown>; required?: string[] };
  run(args: Record<string, unknown>): Promise<unknown>;
}

const VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
type Id = string | number | null;
interface Rpc { jsonrpc?: string; id?: Id; method?: string; params?: Record<string, unknown> }

const ok = (id: Id, result: unknown) => ({ jsonrpc: "2.0", id, result });
const err = (id: Id, code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });

async function one(m: Rpc, tools: Tool[]): Promise<object | null> {
  const id = m.id ?? null;
  if (m.jsonrpc !== "2.0" || typeof m.method !== "string") return err(id, -32600, "Invalid request");
  if (m.id === undefined) return null; // a notification: nothing to answer
  switch (m.method) {
    case "initialize": {
      const asked = String(m.params?.protocolVersion ?? "");
      return ok(id, { protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0], capabilities: { tools: {} },
        serverInfo: { name: "nichedawn", version: "0.3.0" },
        instructions: "Daily scan of the Chrome Web Store for search terms that are just starting. Verdicts: GO (build now), WATCH (look by hand), SKIP." });
    }
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, { tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case "tools/call": {
      const tool = tools.find((t) => t.name === m.params?.name);
      if (!tool) return err(id, -32602, `Unknown tool: ${String(m.params?.name)}`);
      try {
        const out = await tool.run((m.params?.arguments as Record<string, unknown>) ?? {});
        return ok(id, { content: [{ type: "text", text: JSON.stringify(out) }] });
      } catch (e) {
        return ok(id, { content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }], isError: true });
      }
    }
    default:
      return err(id, -32601, `Method not found: ${m.method}`);
  }
}

export async function handleMcp(req: Request, tools: Tool[]): Promise<Response> {
  if (req.method !== "POST") return new Response("Use POST", { status: 405, headers: { Allow: "POST" } });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json(err(null, -32700, "Parse error"), { status: 400 });
  }
  const batch = Array.isArray(body);
  const answers = (await Promise.all((batch ? (body as Rpc[]) : [body as Rpc]).map((m) => one(m ?? {}, tools)))).filter((a) => a !== null);
  if (!answers.length) return new Response(null, { status: 202 });
  return Response.json(batch ? answers : answers[0]);
}
