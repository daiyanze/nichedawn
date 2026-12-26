/**
 * /llms.txt: what the site is and where its plain pages are, for agents that look for it (llmstxt.org). Google Search
 * does not read it. The build writes it, with ORIGIN for the site's address.
 */
import type { DocFile } from "../lean/docs";
import type { Post } from "./blog";
import { manualPath } from "./manual";
import { span, weeklyPath, type Report } from "./report";
import { onlySelling } from "./selling";
import { ORIGIN } from "./summary";
import type { Year } from "./year";
import { yearPath } from "./yearpage";

export function llmsText(manual: DocFile[], posts: Post[], reports: Report[], years: Year[] = []): string {
  const line = (path: string, name: string, about = "") => `- [${name}](${ORIGIN}${path})${about && `: ${about}`}`;
  const part = (title: string, lines: string[]) => (lines.length ? [`## ${title}\n\n${lines.join("\n")}`] : []);
  return [
    "# Nichedawn",
    "> Nichedawn checks the whole Chrome Web Store for changes once a day, finds keywords that keep turning up in the names of new extensions, and calls each one Build now, Watch or Skip.",
    "The pages below read without a login. The full data (trends, rivals, lists<!--on download-->, downloads<!--/on--><!--on mcp--> and the MCP server<!--/on-->) needs an account. The user counts are the store's own rounded numbers.",
    ...part("Results", [
      `<!--on record-->${line("/record", "Track record", "what became of the keywords that were called Build now or Watch, and what launching late costs")}<!--/on-->`,
      ...years.map((y) => line(yearPath("en", y.year), `The ${y.year} Chrome extension report`, "launches by month, the share about AI, words that grew, users, and popular extensions without an update")),
      line("/report", "Reports", "the ten new keywords that moved most, week by week, and the look back at a year once it is out"),
      ...reports.slice(0, 4).map((r) => line(weeklyPath("en", r.to), `Week of ${span(r.from, r.to, "en")}`)),
    ]),
    ...part("User Manual", manual.map((d) => line(manualPath("en", d.slug), d.title, d.description))),
    ...part("Blog", posts.slice(0, 20).map((p) => line(`/blog/${p.slug}`, p.title, p.description))),
    ...part("For agents", [line("/agent.md", "agent.md", "how to add the MCP server")]).map((p) => `<!--on mcp-->${p}<!--/on-->`),
    ...part("Optional", [onlySelling(line("/pricing", "Pricing", "what Pro costs and how many uses a day there are")), line("/manual/zh", "User Manual in Chinese"), line("/legal/terms", "Terms of use"), line("/legal/privacy", "Privacy policy")]),
  ].join("\n\n") + "\n";
}
