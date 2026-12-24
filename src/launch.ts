/**
 * The launch helper (/launch): where to tell people about a new extension, what each place asks, and a prompt with which
 * the reader's own AI helps to write the text. All of it is worked out in the browser: nothing typed there is sent, and
 * this site asks no AI. The rules were read on the pages in `source` on the day in `checked`; read them again when they
 * change, and move the day. Chinese for every sentence is in web/shell/zh.ts (test/launch.test.ts looks for it).
 */
import { markedStore, placeOf, trackedLink } from "./linkplaces";

export interface Kit { name: string; words: string; term: string; link: string; site: string; dev: boolean; zh: boolean }
export const NO_KIT: Kit = { name: "", words: "", term: "", link: "", site: "", dev: false, zh: false };

/** The link to post in a place (linkplaces.ts), for an extension whose store page is known. code: of the tracked link its publisher made for it. Null: the place takes no link of ours, or there is none yet. */
export function linkAt(p: Pick<Place, "id">, item: string | null, code: string | null, origin: string): string | null {
  const at = item ? placeOf(p.id) : undefined;
  return !at ? null : at.direct ? markedStore(item!, at.id) : code && trackedLink(origin, code);
}

export type When = "now" | "launch" | "later";
export interface Place {
  id: string; name: string; url: string; when: When;
  /** who it is for; everybody when left out */
  only?: "dev" | "zh";
  cost: string;
  /** what has to be done days before, "" for nothing */
  ahead: string;
  rules: string[];
  /** the texts it asks for, for the prompt */
  asks: string[];
  /** it does not take text an AI wrote: the prompt then asks for questions and checks, never for text */
  own?: true;
  source: [label: string, url: string][];
  /** null: the place itself publishes no such rules, or they could not be read */
  checked: string | null;
}

export const PLACES: Place[] = [
  {
    id: "cws", name: "Chrome Web Store", url: "https://chrome.google.com/webstore/devconsole", when: "now", cost: "Free to change",
    ahead: "Get the store page right first: every other place sends people there",
    rules: [
      "Search in the store reads the words of your page, and ranking also looks at ratings and at how many people keep the extension",
      "Installs, ratings and reviews that are paid for or rewarded break the store's rules",
      "The Featured badge is gone. Editors' choice took its place, and nobody can put an extension forward for it",
    ],
    asks: ["A name of at most 75 characters", "A summary of at most 132 characters", "A full description that opens with what the extension does", "A caption for each of up to five screenshots"],
    source: [["Discovery", "https://developer.chrome.com/docs/webstore/discovery"], ["Spam and abuse", "https://developer.chrome.com/docs/webstore/program-policies/spam-and-abuse"]], checked: "2026-12-22",
  },
  {
    id: "edge", name: "Microsoft Edge Add-ons", url: "https://partner.microsoft.com/dashboard/microsoftedge/overview", when: "now", cost: "Free",
    ahead: "The review takes up to seven business days",
    rules: ["Take update_url out of the manifest", "Where the name or description says Chrome, it has to say Microsoft Edge", "The description has 250 to 10,000 characters", "Up to seven search terms of 30 characters, 21 words in all"],
    asks: ["A description of 250 to 10,000 characters that does not mention Chrome", "Up to seven search terms of at most 30 characters each, 21 words in all"],
    source: [["Porting", "https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/port-chrome-extension"], ["Publishing", "https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension"]], checked: "2026-12-07",
  },
  {
    id: "firefox", name: "Firefox Add-ons", url: "https://addons.mozilla.org/developers/", when: "now", cost: "No fee mentioned",
    ahead: "Up to 24 hours, longer when a person reviews it",
    rules: ["The manifest has to say which data is collected, also when it is none", "Try it in Firefox first: some Chrome APIs are missing there"],
    asks: ["A short summary", "A full description that does not mention Chrome", "A note for the reviewer: how to test it, and why it needs each permission"],
    source: [["Review and signing", "https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/"], ["Data consent", "https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/"]], checked: "2026-12-22",
  },
  {
    id: "alternativeto", name: "AlternativeTo", url: "https://alternativeto.net/", when: "now", cost: "Free, a faster review is paid",
    ahead: "The free queue holds several thousand apps and gives no date",
    rules: ["Released software in English only: no closed beta, no waitlist", "Simple tools with one purpose, clones and thin layers over an AI model are turned down", "Its rules do not say whether extensions in general are taken"],
    asks: ["A factual description of two or three short paragraphs", "The three to five products people would replace with this one, and one honest difference to each"],
    source: [["FAQ", "https://alternativeto.net/faq"]], checked: "2026-12-23",
  },
  {
    id: "producthunt", name: "Product Hunt", url: "https://www.producthunt.com/", when: "launch", cost: "Free",
    ahead: "A new personal account waits a week before it can post, or subscribes to the newsletter to post at once",
    rules: ["A launch day begins at 12:01 AM Pacific time, and can be set up to 30 days ahead", "Asking for upvotes can get the launch removed. Ask people to try it and say what they think", "Waitlists, directories, lists and reports are not featured", "At least one image, best at 1270 × 760, and a logo of 240 × 240"],
    asks: ["A name of at most 40 characters", "A tagline of at most 60 characters", "A description of at most 500 characters", "A first comment as the maker, well under the limit of 5,000 characters: why I built it, what it does, what it cannot do yet, one question to the reader"],
    source: [["Product page", "https://help.producthunt.com/en/articles/17834537-4-build-your-product-page"], ["What to avoid", "https://help.producthunt.com/en/articles/17734384-5-how-to-promote-your-launch-and-what-to-avoid"], ["Launch date", "https://help.producthunt.com/en/articles/17734355-3-set-your-goals-and-pick-your-launch-date"]], checked: "2026-12-22",
  },
  {
    id: "peerlist", name: "Peerlist Launchpad", url: "https://peerlist.io/launchpad", when: "launch", cost: "No price on its help pages",
    ahead: "Your profile has to be verified, with your real name and a picture, and the project filled in to 100%",
    rules: ["Launches open on Mondays. On other days you can schedule one", "People only, no company accounts", "Do not ask for upvotes, in posts or in messages"],
    asks: ["A tagline", "A description that ends with the one thing I want feedback on"],
    source: [["How to launch", "https://help.peerlist.io/individual/launchpad/how-to-launch-a-project-on-peerlist-launchpad"], ["Guidelines", "https://help.peerlist.io/individual/launchpad/guidelines-faqs"]], checked: "2026-12-22",
  },
  {
    id: "hn", name: "Show HN", url: "https://news.ycombinator.com/showhn.html", when: "launch", cost: "Free",
    ahead: "Take part in other threads first: the site is not meant to be used mainly for promotion",
    rules: ["The title begins with Show HN", "People can try it now, best without an account or an e-mail address", "Text written by an AI is not allowed, nor are comments edited by one", "Do not ask anybody to upvote or comment"],
    asks: ["The title", "A first comment: what it is, why I made it, how it works inside, what is not good yet"], own: true,
    source: [["Show HN", "https://news.ycombinator.com/showhn.html"], ["Guidelines", "https://news.ycombinator.com/newsguidelines.html"]], checked: "2026-12-22",
  },
  {
    id: "devhunt", name: "DevHunt", url: "https://devhunt.org/", when: "launch", only: "dev", cost: "Free page, a launch week costs $49",
    ahead: "",
    rules: ["Tools for developers only", "The free page stays up. Only the paid launch week puts it on the home page"],
    asks: ["A slogan", "A short description that says what a developer does with it"],
    source: [["FAQ", "https://devhunt.org/faq"]], checked: "2026-12-23",
  },
  {
    id: "reddit", name: "Reddit", url: "https://www.reddit.com/", when: "launch", cost: "Free",
    ahead: "Join in for a while first: Reddit's rule of thumb is one post of your own work in ten",
    rules: ["Look for the subreddit of the people who have the problem, and read its rules in the sidebar: each has its own on self-promotion", "Never ask for votes: messages that ask for them can get an account banned", "We could not read the rules of single subreddits such as r/chrome_extensions or r/SideProject"],
    asks: ["A title that names the problem, without the product's name", "A post that is worth reading without the link: the problem, what I tried, what I built, what does not work yet", "A first line that says I made it"],
    source: [["Reddiquette", "https://support.reddithelp.com/hc/en-us/articles/205926439-Reddiquette"]], checked: "2026-12-22",
  },
  {
    id: "v2ex", name: "V2EX 分享创造", url: "https://www.v2ex.com/go/create", when: "launch", only: "zh", cost: "Free",
    ahead: "",
    rules: ["The node 分享创造 welcomes new work by independent developers. Marketing of a company belongs in 推广", "Text made by an AI is not allowed"],
    asks: ["标题", "正文：为什么做、能做什么、还有哪些不足、想听哪方面的意见"], own: true,
    source: [["Nodes", "https://www.v2ex.com/help/node"], ["About", "https://www.v2ex.com/about"]], checked: "2026-12-23",
  },
  {
    id: "appinn", name: "小众软件 发现频道", url: "https://meta.appinn.net/c/faxian/10", when: "launch", only: "zh", cost: "Free, over ¥100 it counts as paid promotion",
    ahead: "Every post is reviewed by hand, and a new account is on hold until then",
    rules: ["Do not copy the text of your store page", "Link the store page or your own site directly, and state the price", "No e-mail address in the post, no address and no big words in the title", "One post per product. Say so if it has no Chinese interface or needs an account"],
    asks: ["标题（不带网址，不用“推荐”“必读”这类词）", "正文：解决什么问题、怎么用、价格、是否需要注册、是否有中文界面"],
    source: [["内容提交规则", "https://meta.appinn.net/t/topic/43728"]], checked: "2026-12-23",
  },
  {
    id: "indiehackers", name: "Indie Hackers", url: "https://www.indiehackers.com/", when: "later", cost: "Free",
    ahead: "People report that a new account has to join in with comments before it can post, and that nobody says how many",
    rules: ["Best once you have numbers: what you tried, what came of it, what you would do differently"],
    asks: ["A title with a real number from my launch", "A post on what I learned, with the extension mentioned once", "One question to other makers at the end"],
    source: [["A thread on it", "https://www.indiehackers.com/post/any-requirements-for-posting-a108d65954"]], checked: null,
  },
  {
    id: "uneed", name: "Uneed", url: "https://www.uneed.best/", when: "later", cost: "$4.99 in the queue, $29.99 to pick the day",
    ahead: "The queue can take several months",
    rules: ["From the queue, a product needs five upvotes to stay listed", "Only worth it if the other places worked"],
    asks: ["A tagline", "A short description", "Up to three tags"],
    source: [["Submitting", "https://uneed.hc.ferndesk.com/how-to-submit-your-first-product-1351h"]], checked: "2026-12-23",
  },
];

/** Left out on purpose, and why. */
export const LEFT_OUT: { name: string; why: string; source?: string }[] = [
  { name: "Groups that trade installs or reviews", why: "The store counts this as manipulation and can take the extension down", source: "https://developer.chrome.com/docs/webstore/program-policies/spam-and-abuse" },
  { name: "The same post in many places", why: "Copied messages to strangers count as spam on Product Hunt, and other places have rules of their own", source: "https://help.producthunt.com/en/articles/17734384-5-how-to-promote-your-launch-and-what-to-avoid" },
  { name: "BetaList", why: "Every submission is paid, and links to a store page are not taken", source: "https://betalist.com/faq" },
  { name: "DEV", why: "Its rules for articles written with an AI do not allow promoting your own business", source: "https://dev.to/guidelines-for-ai-assisted-articles-on-dev" },
];

/** The places for this extension, in the order to go through them. */
export const placesFor = (k: Pick<Kit, "dev" | "zh">) => PLACES.filter((p) => !p.only || k[p.only]);

/** What arrives in the address (?name=&words=&term=&link=), for a page that knows the extension already. Null: nothing. */
export function kitFrom(q: URLSearchParams, was: Kit): Kit | null {
  const given = (["name", "words", "term", "link", "site"] as const).filter((f) => q.get(f)?.trim());
  if (!given.length) return null;
  // another extension: what was typed for the last one must not mix with it
  const same = !q.get("name")?.trim() || q.get("name")!.trim() === was.name;
  return { ...(same ? was : NO_KIT), ...Object.fromEntries(given.map((f) => [f, q.get(f)!.trim().slice(0, 500)])) };
}

/** What was kept on this device, whatever shape it is in. */
export function readKit(s: string | null): { kit: Kit; done: string[] } {
  let x: { kit?: Record<string, unknown>; done?: unknown } | null = null;
  try { x = JSON.parse(s ?? "null"); } catch { /* nothing usable */ }
  const kit = { ...NO_KIT } as Record<string, unknown>;
  for (const [f, v] of Object.entries(NO_KIT)) if (typeof x?.kit?.[f] === typeof v) kit[f] = x!.kit![f];
  return { kit: kit as unknown as Kit, done: Array.isArray(x?.done) ? x.done.filter((d) => PLACES.some((p) => p.id === d)) : [] };
}

/** Midnight and a minute in California on the day after `now`: when a launch day of Product Hunt begins. */
export function nextLaunchDay(now: number): Date {
  const la = (t: number) => new Intl.DateTimeFormat("en-GB", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit" }).format(t);
  const d = new Date(now + 864e5);
  // seven or eight hours behind UTC, by the season
  const at = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 8, 1);
  return new Date(la(at) === "00:01" ? at : at - 36e5);
}

const about = (k: Kit) => [
  `- Name: ${k.name || "[name]"}`,
  `- What it does: ${k.words || "[one or two sentences]"}`,
  ...(k.term ? [`- What people search for to find it: ${k.term}`] : []),
  `- Store page: ${k.link || "[link]"}`,
  ...(k.site ? [`- Website: ${k.site}`] : []),
  `- Made for: ${k.dev ? "developers" : "[who has this problem]"}`,
];

/** The prompt for the reader's own AI. talk: the language it speaks with them; the text itself is in the language of the place. */
export function launchPrompt(p: Place, k: Kit, talk: "en" | "zh"): string {
  const text = p.only === "zh" ? "Chinese" : "English";
  const L = [
    p.own ? `I am about to post my Chrome extension on ${p.name} and will write the text myself. Help me prepare it.` : `I am about to put my Chrome extension on ${p.name}. Help me write the text.`,
    "", "## My extension", ...about(k),
    "", p.own ? "## What I have to write" : "## What to write", ...p.asks.map((a) => `- ${a}`),
    "", `## What ${p.name} asks`, ...p.rules.map((r) => `- ${r}`),
    `- ${p.checked ? `These were read on ${p.checked}.` : "These are not from an official page."} Tell me to read the current ones before I post: ${p.source.map(([, u]) => u).join(" ")}`,
    "", "## How to work",
    "- First ask me, in one go, up to five questions on what you cannot know: why I built it, what it cannot do yet, what it costs, what happens to people's data. Wait for my answers.",
  ];
  if (p.own) L.push(
    `- Do not write, rewrite or translate any sentence for me, not even as an example: ${p.name} does not allow text from an AI.`,
    "- From my answers, give me a list of the facts worth telling, in a good order, as short notes.",
    "- When I paste my draft, point out what is unclear, wrong, exaggerated or against the rules. Say where and why, and leave the wording to me.",
  );
  else L.push(
    "- Use only facts from this prompt and my answers. Never make up numbers, users, quotes or reviews. Where a fact is missing, leave a [gap].",
    "- Write the way a person tells a friend about it: short sentences, no slogans, no emoji. Name one thing it cannot do.",
    "- Count the characters where there is a limit, and show the count.",
    `- Write the text in ${text}, for ${p.name} alone: I will not paste it anywhere else.`,
    "- After that, list the sentences I should put into my own words before I post.",
  );
  L.push("- Do not ask for upvotes, installs or good reviews anywhere, and do not suggest trading them.");
  if (talk === "zh") L.push(`- Talk to me in Chinese.${p.own || text === "Chinese" ? "" : " The text itself stays in English."}`);
  return L.join("\n") + "\n";
}
