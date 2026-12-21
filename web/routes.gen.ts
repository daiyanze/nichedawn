// Made by lean/fsroutes.ts from the files in pages/: do not edit. The build writes it again.
import { pageRoute, type RouteEntry } from "../lean";

export const routes: [string, RouteEntry][] = [
  ["/agent", pageRoute(() => import("./pages/agent"))],
  ["/check", pageRoute(() => import("./pages/check"))],
  ["/day/:day", pageRoute(() => import("./pages/day/[day]"))],
  ["/dev", pageRoute(() => import("./pages/dev"))],
  ["/devs", pageRoute(() => import("./pages/devs"))],
  ["/export", pageRoute(() => import("./pages/export"))],
  ["/following", pageRoute(() => import("./pages/following"))],
  ["/item", pageRoute(() => import("./pages/item"))],
  ["/items", pageRoute(() => import("./pages/items"))],
  ["/method", pageRoute(() => import("./pages/method/index"))],
  ["/method/:page", pageRoute(() => import("./pages/method/[page]"))],
  ["/ports", pageRoute(() => import("./pages/ports"))],
  ["/record", pageRoute(() => import("./pages/record"))],
  ["/replay", pageRoute(() => import("./pages/replay"))],
  ["/signals", pageRoute(() => import("./pages/signals"))],
  ["/stats", pageRoute(() => import("./pages/stats"))],
  ["/store", pageRoute(() => import("./pages/store"))],
  ["/term", pageRoute(() => import("./pages/term"))],
  ["/terms", pageRoute(() => import("./pages/terms"))],
  ["/today", pageRoute(() => import("./pages/today"))],
  ["/week", pageRoute(() => import("./pages/week"))],
  ["/wins", pageRoute(() => import("./pages/wins"))],
];
