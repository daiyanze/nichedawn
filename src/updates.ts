/**
 * Tells the pages that are open that a new version of the site is up (/api/live, web/lib/update.ts is the other end).
 *
 * One Durable Object holds a WebSocket to every open page. It sleeps while nothing happens (WebSocket hibernation), so
 * open pages cost next to nothing. A deploy does not wake it, so the new Worker does, with the first request it answers
 * (announce(); the status page asks something every minute): the object then starts with the new code, sees that BUILD is
 * not the one it wrote down last, and sends the new one to every page. A page whose connection was cut hears it when it connects again.
 *
 * BUILD is a fingerprint of the app's code and style (scripts/build.ts): the daily deploy that only brings new data
 * leaves it as it is, and no page is loaded again for it.
 */
import { ASK_VERSION } from "./config";

declare const __BUILD__: string;
/** The version of the app that belongs to this Worker; "" outside a build (tests). */
export const BUILD = typeof __BUILD__ === "string" ? __BUILD__ : "";

export interface UpdatesEnv { UPDATES?: DurableObjectNamespace }

export class Updates {
  constructor(private ctx: DurableObjectState, _env: unknown, private build = BUILD) {
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(ASK_VERSION, build));
    if (ctx.storage.kv.get("build") === build) return;
    ctx.storage.kv.put("build", build);
    for (const ws of ctx.getWebSockets()) this.tell(ws);
  }

  fetch(req: Request): Response {
    if (req.headers.get("Upgrade")?.toLowerCase() !== "websocket") return Response.json({ build: this.build }, { headers: { "Cache-Control": "no-store" } });
    const { 0: page, 1: ours } = new WebSocketPair();
    this.ctx.acceptWebSocket(ours);
    this.tell(ours);
    return new Response(null, { status: 101, webSocket: page });
  }

  /** Pages have nothing to say but ASK_VERSION, which never gets here. */
  webSocketMessage() {}
  webSocketClose() {}
  webSocketError() {}

  private tell(ws: WebSocket) {
    try { ws.send(this.build); } catch { /* it has gone; the page connects again */ }
  }
}

/** The one object that holds every connection. */
const object = (ns: DurableObjectNamespace) => ns.get(ns.idFromName("site"));

let announced = false;
/**
 * Wakes the object once for each start of this Worker, so that it takes on the code of a new version and says so. While a
 * deploy spreads the object can still have the old code: then the next request tries again. Never breaks an answer.
 */
export async function announce(env: UpdatesEnv, build = BUILD): Promise<void> {
  if (announced || !build || !env.UPDATES) return;
  announced = true;
  announced = await object(env.UPDATES).fetch("https://site/api/live").then((r) => r.json<{ build: string }>()).then((b) => b.build === build)
    .catch((e) => { console.error("announce:", e); return false; });
}

/** /api/live: a WebSocket for a page of this site, or the version as JSON for anybody. */
export async function live(req: Request, url: URL, env: UpdatesEnv): Promise<Response> {
  if (req.method !== "GET" || !env.UPDATES) return new Response("Not found", { status: 404 });
  // a browser says which site a connection is for: other sites have no use for it
  if (req.headers.has("Upgrade") && req.headers.get("Origin") !== url.origin) return new Response("Not for other sites", { status: 403 });
  return object(env.UPDATES).fetch(req);
}
