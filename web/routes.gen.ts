// Made by lean/fsroutes.ts from the files in pages/: do not edit. The build writes it again.
import { pageRoute, type RouteEntry } from "../lean";
import { hot } from "../lean/hot";

export const routes: [string, RouteEntry][] = [
  ["/", pageRoute(() => import("./pages/index"))],
  ["/account", pageRoute(() => import("./pages/account"))],
  ["/admin", pageRoute(() => import("./pages/admin/index"))],
  ["/admin/features", pageRoute(() => import("./pages/admin/features"))],
  ["/admin/limits", pageRoute(() => import("./pages/admin/limits"))],
  ["/admin/mail", pageRoute(() => import("./pages/admin/mail/index"))],
  ["/admin/mail/edit", pageRoute(() => import("./pages/admin/mail/edit"))],
  ["/admin/mail/sent", pageRoute(() => import("./pages/admin/mail/sent"))],
  ["/admin/mail/template", pageRoute(() => import("./pages/admin/mail/template"))],
  ["/admin/monitor", pageRoute(() => import("./pages/admin/monitor"))],
  ["/admin/pipeline", pageRoute(() => import("./pages/admin/pipeline"))],
  ["/admin/ports", pageRoute(() => import("./pages/admin/ports"))],
  ["/admin/pro", pageRoute(() => import("./pages/admin/pro"))],
  ["/admin/requests", pageRoute(() => import("./pages/admin/requests"))],
  ["/admin/sponsors", pageRoute(() => import("./pages/admin/sponsors"))],
  ["/admin/usage", pageRoute(() => import("./pages/admin/usage"))],
  ["/admin/users", pageRoute(() => import("./pages/admin/users"))],
  ["/admin/visitors", pageRoute(() => import("./pages/admin/visitors"))],
  ["/admin/wins", pageRoute(() => import("./pages/admin/wins"))],
  ["/agent", pageRoute(() => import("./pages/agent"))],
  ["/check", pageRoute(() => import("./pages/check"))],
  ["/compare", pageRoute(() => import("./pages/compare"))],
  ["/day/:day", pageRoute(() => import("./pages/day/[day]"))],
  ["/dev", pageRoute(() => import("./pages/dev"))],
  ["/devs", pageRoute(() => import("./pages/devs"))],
  ["/export", pageRoute(() => import("./pages/export"))],
  ["/following", pageRoute(() => import("./pages/following"))],
  ["/item", pageRoute(() => import("./pages/item"))],
  ["/items", pageRoute(() => import("./pages/items"))],
  ["/launch", pageRoute(() => import("./pages/launch"))],
  ["/login", pageRoute(() => import("./pages/login"))],
  ["/mail-off", pageRoute(() => import("./pages/mail-off"))],
  ["/method", pageRoute(() => import("./pages/method/index"))],
  ["/method/:page", pageRoute(() => import("./pages/method/[page]"))],
  ["/mine", pageRoute(() => import("./pages/mine/index"))],
  ["/mine/check", pageRoute(() => import("./pages/mine/check"))],
  ["/ports", pageRoute(() => import("./pages/ports"))],
  ["/record", pageRoute(() => import("./pages/record"))],
  ["/removal", pageRoute(() => import("./pages/removal"))],
  ["/replay", pageRoute(() => import("./pages/replay"))],
  ["/signals", pageRoute(() => import("./pages/signals"))],
  ["/sponsor", pageRoute(() => import("./pages/sponsor/index"))],
  ["/sponsor/apply", pageRoute(() => import("./pages/sponsor/apply"))],
  ["/sponsor/mine", pageRoute(() => import("./pages/sponsor/mine"))],
  ["/stats", pageRoute(() => import("./pages/stats"))],
  ["/store", pageRoute(() => import("./pages/store"))],
  ["/term", pageRoute(() => import("./pages/term"))],
  ["/terms", pageRoute(() => import("./pages/terms"))],
  ["/week", pageRoute(() => import("./pages/week"))],
  ["/wins", pageRoute(() => import("./pages/wins/index"))],
  ["/wins/new", pageRoute(() => import("./pages/wins/new"))],
];

// the dev server only (lean/hot.ts): a saved page is drawn again in place. The build drops it
if (import.meta.hot) {
  import.meta.hot.accept();
  void hot(import.meta.hot.data, routes);
}
