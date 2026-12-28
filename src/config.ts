/** Watch terms and every threshold, in one place so they can be tuned. */
import { FEATURES } from "./features";
import type { Caps, Feature, Limit, Limits, AlikeSet, FewSet, ListSet, NameSet, PortSet, ProPlan, ProPrices, ProSale, ProSubPlan, SponsorPrices, RereadSet, SiteSet, TrialSet } from "./me";

/** The folder of the site the app's pages live under: the landing page is at /, the app under /app. Feeds, alerts and the extension put it in front of a page's path. */
export const APP = "/app";

/** What an open page sends over its connection to hear the version of the site again (updates.ts answers without waking up). */
export const ASK_VERSION = "?";

/** The pages offered to search engines (summary.ts, the sitemap): extensions with fewer users than this say too little to be worth listing.
 * The sitemap names only those with `listed` users: tens of thousands of short pages alike would make the whole site look thin. Lower it when most of these are indexed. */
export const INDEX = { users: 1000, listed: 20_000 };

/** The weekly report (report.ts): how many keywords it lists, and how young the first extension of one has to be. */
export const REPORT = { top: 10, newDays: 60 };

/** The yearly reports (yearpage.ts) that are public. One that is not named here is on the staging site only: the build of the real site leaves out its page, its places in lists and its picture. */
export const YEARS_OPEN: number[] = [];

/** Well-known host products. The Terms page groups terms by them; the scan itself does not use this list. */
export const HOSTS: string[] = ["chatgpt", "claude", "gemini", "grok", "notebooklm", "copilot", "perplexity", "deepseek", "meta ai", "muse", "claude duet", "codex", "claude code", "cursor", "antigravity", "opencode", "google flow", "veo", "sora", "google vids", "ai mode", "ai studio", "manus", "lovable", "kimi", "qwen", "mistral", "whatsapp", "youtube", "twitter", "instagram", "tiktok", "linkedin", "reddit", "discord", "twitch", "netflix", "spotify", "amazon", "shopify", "temu", "etsy", "ebay", "figma", "canva", "notion", "github", "gmail", "google docs", "google sheets", "google meet", "google maps", "google drive", "google calendar", "zoom", "slack", "teams", "telegram", "facebook", "threads", "bluesky", "pinterest", "substack", "medium", "upwork", "indeed", "stripe", "quickbooks", "salesforce", "hubspot", "jira", "trello", "airtable", "obsidian", "kindle", "udemy", "coursera", "duolingo", "chess.com", "roblox", "steam", "tradingview", "polymarket", "binance", "zillow", "airbnb", "booking", "vinted", "mercari", "rakuten", "shein", "aliexpress", "tiktok shop", "suno", "midjourney", "elevenlabs", "heygen", "kling", "runway", "hugging face", "ollama", "openrouter", "mcp", "agent"];

/** Terms checked every day whatever the detection finds. */
export const WATCH_TERMS: string[] = ["claude duet", "duet usage", "duet export", "openai dots", "chatgpt dots", "dots auto approve", "meta muse", "muse ai", "muse export", "muse to pdf", "muse folders", "muse auto approve", "muse usage", "hide ai mode", "remove google sidebar", "sound stickers", "whatsapp audio sticker", "chatgpt usage meter", "codex usage", "gemini usage", "antigravity", "google vids", "ai slop detector", "gpt-6.1", "gemini 4"];

/**
 * Extensions left out of everything the scan reads from the store: store ids. The ones whose publisher asked are in D1
 * (src/removed.ts; the admin page adds them) and `bun run removed` brings them here for a run: this list stays empty,
 * and is for leaving one out without the database.
 */
export const REMOVED: string[] = [];

/** How the scan names itself to the store. */
export const USER_AGENT = "nichedawn/0.2 (+https://github.com/daiyanze/nichedawn)";

export const SCAN = {
  storeBase: "https://chromewebstore.google.com",
  minIds: 300_000, // fewer ids than this = incomplete sitemap, the run fails
  maxNew: 6000, // details read per day at most
  maxTerms: 400, // detected terms checked per day at most
  maxFollowed: 300, // terms people follow checked per day at most, besides the scan's own; past that they take turns
  maxMine: 300, // extensions on people's own lists (mine.ts) read per day at most
  maxFollowedItems: 300, // extensions people follow read per day at most, the most followed first
  shardsPerBatch: 4,
  // The store rebuilds its sitemap once a day, on 2026-12-21 between 06:09 and 07:04 JST. A scan that finds the
  // previous day's list reads it again every staleEveryMinutes, for staleMaxMinutes at most.
  staleEveryMinutes: 10,
  staleMaxMinutes: 60,
  detailsPerBatch: 100,
  matchCap: 60, // extensions counted per term at most: the matchBig biggest, then the newest
  matchBig: 10,
  youngDays: 30, // a match launched this recently is read again unless its reading is from yesterday or today
  keptDays: 8, // any other match is read again when its reading is older than this (the re-read cycle of recent ones is 7)
  connections: 4, // requests in flight per batch; scan.ts runs one batch at a time
  retries: 10, // tries per request (2026-12-17 Grant: max 10, 30 s apart)
  retryDelayMs: 30_000,
  keepRunsDays: 30,
  trendDays: 100, // history kept per term; must cover the last RECORD checkpoint
};

/**
 * The rolling re-read (see refresh.ts), in three tiers by age. first: until an administrator saves others (rereadset.ts, /app/admin/reread).
 * An extension launched in the last `young` days is read once in `youngEvery` days, one of the last `mid` days once in `midEvery`, any other
 * once in `every`. max: pages a day. It is bounded so that it can never cost the day its results: youngest first, at most max pages and maxMinutes,
 * two tries a page, and it stops when a batch mostly fails. top.every stays under SCAN.keepRunsDays and CHECK.staleDays, top.youngEvery
 * within CHECK.freshDays, or the instant check would read the store itself instead.
 */
export const REFRESH = {
  first: { on: true, young: 30, youngEvery: 1, mid: 90, midEvery: 3, every: 14, max: 90_000 } as RereadSet,
  floor: { young: 1, youngEvery: 1, mid: 2, midEvery: 1, every: 1, max: 1000 },
  top: { young: 180, youngEvery: 3, mid: 365, midEvery: 14, every: 28, max: 90_000 },
  maxMinutes: 55,
  tries: 2,
};

/**
 * Verdict thresholds (see judge.ts for where each one comes from). `rule` is the version of the rules: it is written with
 * every verdict, and the track record counts each version apart. Raise it when a change
 * here or in judge.ts changes calls.
 */
export const JUDGE = {
  rule: 2,
  takenUsers: 10000,
  /** a new extension is growing from this many users and followerPace users a day on */
  growUsers: 100,
  followerPace: 10,
  /** publishers with a growing extension that Build now takes */
  growPublishers: 2,
  lateDays: 45,
  leaderPace: 100,
  spamMinEntrants: 8,
  spamMedianUsers: 20,
  crowdedEntrants: 10,
  minSignalUsers: 300,
};
/** Rule 1, up to December 2026, called a term late after this many days. Its calls stay as they were published. */
export const RULE1_LATE_DAYS = 14;

/** Openings (see gaps.ts): the biggest extension of a term must have this many users; "stale" is this long without
 * an update; "low rating" is a rating under lowRating from at least minRatings ratings. */
/**
 * How the extensions with a term did (fate.ts): fewer than `few` users counts as next to none, `days` is how long one has had to find
 * its users, and under `enough` extensions nothing is concluded. `from`: the first day the scan could see that one had left the store.
 */
export const FATE = { few: 100, some: 1000, days: 365, enough: 10, from: "2026-12-20" };
export const GAP = { minUsers: 1000, staleDays: 365, lowRating: 3.5, minRatings: 10 };

/** The track record (see record.ts): flagged terms are checked again at these ages (days), at most
 * followUpsPerDay a day; the payoff table counts only waves and entrants at least settledDays old. */
export const RECORD = {
  checkpoints: [7, 30, 90],
  graceDays: 7,
  followUpsPerDay: 60,
  settledDays: 7,
  lagBands: [[0, 1], [2, 4], [5, 14], [15, 44], [45, null]] as [number, number | null][],
};

/** Publishers (see devs.ts): the window for "recent" (only publishers with a launch in it are listed), what counts as
 * launching in bulk, and how many of each one's extensions the list carries. */
export const DEVS = { days: 30, bulkLaunches: 5, bulkMedianUsers: 20, listItems: 3 };

/** The rising board by growth leaves out extensions with fewer users than this before (boards.ts), and so does its index (backfill.ts). */
export const RISING_FLOOR = 100;

/** Every list goes out this many rows at a time, on the site and to AI apps, and no address can ask for more: a page of a list is one use, so its size is part of the limits. */
export const LIST = { rows: 25 };

/**
 * The instant check (see live.ts). It takes the scan's reading of an extension when it is recent enough: freshDays for
 * one launched in the last youngDays, staleDays for any other (the rolling re-read keeps those within REFRESH.top.every).
 * It reads at most maxLive store pages itself; once the store answers 429/503 or a page without data, it reads none
 * for busyMinutes (every check in that Cloudflare location then answers from the scan's readings).
 */
export const CHECK = {
  maxWords: 6, maxChars: 60, connections: 4, cacheSeconds: 86400, partialCacheSeconds: 3600, rows: 12,
  youngDays: 30, freshDays: 3, staleDays: 35, maxLive: 15, busyMinutes: 30,
};

export const OFF_LIMITS = ["download", "downloader", "drm", "audible", "vpn", "proxy", "adblock", "ad block", "crack",
  "cheat", "bot for", "scraper", "export followers", "bulk unfollow", "auto like", "auto follow"];
export const NEEDS_DEVICE = ["printer", "3d print", "makerworld", "bambu", "snapmaker", "anycubic", "creality", "flashforge",
  "elegoo", "qidi", "sovol", "smart tv", "router", "camera", "obd", "garmin", "fitbit"];

/**
 * Firefox add-ons (see amo.ts): read whole once a day from Mozilla's public add-ons API, one request at a time.
 * A search answers at most `window` results, so the read goes by ranges of creation dates that each fit.
 */
export const AMO = {
  base: "https://addons.mozilla.org/api/v5/addons/search/",
  addon: "https://addons.mozilla.org/api/v5/addons/addon/", // one add-on, by id
  pageSize: 50, // the API's maximum
  window: 30_000, // results one search can page through (page 601 of 50 is "Invalid page")
  delayMs: 700, // between requests
  tries: 4,
  maxThrottleSeconds: 300, // a longer "throttled" answer stops the read
  minItems: 100_000, // fewer extensions than this = an incomplete answer, the run fails
  minReadShare: 0.97, // of the extensions the API counted, this share must have been read
  staleDays: 7, // an extension no read has seen for this long has left the store
  firstDay: "2004-01-01",
};

/**
 * A term is open in another store when its biggest Chrome extension has minChromeUsers and the other store has
 * nothing with the term, or nothing with as many users as `low` (per store: their user counts are not alike).
 */
/** Words a term may not begin or end with to count as open elsewhere: such a term is a piece of a longer name, not a thing to build. */
export const PORT_EDGE_WORDS = ["a", "an", "the", "for", "to", "from", "of", "in", "on", "at", "by", "as", "and", "or", "with", "that", "it", "any", "no", "vs", "before", "you", "your", "my", "is"];

export const PORT = { termsPerQuery: 25, itemsPerPage: 20_000 };

/** The other way (portins.ts): extensions people use on Firefox while Chrome has none like them. What the daily job compares; what the list shows of it is PORT_SET. */
export const PORT_IN = {
  rare: 60, // a word in fewer Chrome names than this can be a product's own name
  summary: 250, // letters of a description that are compared
  perPage: 20_000,
  minFirefox: 2500, minChrome: 40_000, // fewer than this to compare = an incomplete read, the run fails
};

/** The conditions of both ways, until an administrator saves others (portset.ts, /app/admin/ports). */
export const PORT_SET = {
  first: {
    // a term is open on Firefox when its biggest Chrome extension has chromeUsers, and none there has otherUsers
    firefox: { chromeUsers: 1000, otherUsers: 100 },
    chrome: {
      users: 1000, // on Firefox
      sameUsers: 100, // a Chrome extension with fewer does not count as having the name
      alikeUsers: 1000, alike: 35, // one with this many users that describes itself this much alike (percent) does the same job; read off the list of 2026-12-25 by hand
      blocking: true, // list those that hold up requests, too
      /** besides OFF_LIMITS: ways round a paywall or a block, shopping rewards, extensions that only change the search engine, the browser half of an antivirus, and what its maker gave up */
      words: ["paywall", "deprecated", "web protection", "unblock", "widevine", "cashback", "cash back", "coupon", "web search", "search engine", "sponsored search", "default search", "suchmaschine", "suchanfragen", "votre recherche google"],
      /** user script managers: Chrome has those under other names (Tampermonkey, Violentmonkey) */
      skip: ["greasemonkey", "firemonkey"],
    },
  } as PortSet,
  // the daily job compares nothing smaller or less alike, so nothing lower can be set. A Chrome extension this much alike is shown as the nearest
  floor: { users: 500, chrome: 100, alike: 25 },
  most: { users: 100_000_000, lines: 200, letters: 60 },
};

/** Login (auth.ts). How many codes go out to everybody in a day is set by the administrator: LIMITS.caps. */
export const LOGIN = {
  sessionDays: 30,
  freshMinutes: 30, // how recent a login must be to delete the account
  cacheSeconds: 60, // how long a session is read from its cookie alone
  codeMinutes: 10,
  codeTries: 5,
  codesPerHour: 5, // to one address
  codesPerDayPerVisitor: 20,
  keepUsesDays: 400, // counts of requests per person and day
  tokens: 10, // personal tokens a person can have
};

/**
 * Who may use each feature and how often a day, until the administrator saves settings of their own (rules.ts, /app/admin/limits).
 * 0: closed, null: no limit. The numbers start tight: raising one later bothers nobody, and the free trial is for trying the site.
 * A list counts by the page (LIST.rows rows): opening it, turning a page, sorting and filtering are a use each, in every list alike. The feed allows one read an hour. They stop nobody before the rules are turned on.
 * member: no limit of anybody's, but up to where the money for Pro goes back (rules.ts, pastFree). Those who paid were promised it, so it is not lowered with the others.
 * pro: for whoever pays (pro.ts), and during the free trial. More than a person needs in a day, too few to copy the data by program; checks stay low, because each can read pages of the store.
 */
const DATA = { visitor: 0, member: 5, pro: 100 }, PAGES = (member: number) => ({ visitor: 0, member, pro: 300 }), READ = { visitor: 0, member: null, pro: null };
export const LIMITS = {
  first: {
    today: READ, check: { visitor: 1, member: 3, pro: 30 }, term: READ, terms: PAGES(4), extension: READ, compare: DATA, mine: READ, sites: PAGES(4), here: { visitor: 20, member: null, pro: null }, beside: { visitor: 10, member: null, pro: null }, listing: { visitor: 0, member: 3, pro: 30 }, names: { visitor: 0, member: 3, pro: 30 }, search: DATA, lists: PAGES(5), publisher: PAGES(4), ports: PAGES(2), signals: PAGES(3),
    reports: READ, record: { visitor: null, member: null, pro: null }, replay: READ, following: READ, feed: { visitor: 0, member: 24, pro: 100 }, weekly: { visitor: 0, member: null, pro: null }, download: { visitor: 0, member: 0, pro: 1 }, mcp: { visitor: 0, member: 5, pro: 150 },
  } as Record<Feature, Limits>,
  // stopped for everybody until the administrator starts them (switches.ts)
  off: ["download", "weekly"] as Feature[],
  // what nobody gets past in a day, whatever they pay (rules.ts). rows: extensions handed out by the lists, searches and pages;
  // terms: how many different terms the lists show (seen.ts), of the 1,000 or so of the last 30 days;
  // the store has about 420,000 extensions, of which 30,000 have 1,000 users or more. month: the same for one account in monthDays days. network: the same for all free accounts behind one connection. check, download: uses. live: store pages read for everybody together. codes: login codes mailed to everybody in 24 hours; the Workers plan includes 3,000 mails a month
  caps: { rows: { visitor: 500, pro: 2000 }, month: { pro: 15_000 }, terms: { visitor: 60, pro: 400, network: 800 }, network: 5000, check: 100, download: 20, live: 5000, codes: 90 } as Caps,
  monthDays: 30,
  most: 100_000, // the highest number that can be set
  cacheMs: 20_000, // how long a Worker keeps the settings before it reads them again
  keepVisitorDays: 14, // counts of people without a login
};

/** The admin pages (admin.ts). */
export const ADMIN = {
  repo: "daiyanze/nichedawn", // whose workflows the buttons start
  runDays: 30, // days of runs shown
  runAgainMinutes: 10, // the same job is not started twice within this
  page: 50, // users per page of the list
  userDays: 14, // days of requests shown for one person
  oddTimes: 20, // a person stands out from this many times a usual day's requests
  oddAtLeast: 2000, // and never under this many
};

/** Corrections and removals asked for by publishers (requests.ts). */
export const MAILING = {
  most: 1000, // people one mail goes to
  perDay: 800, // in any 24 hours. Cloudflare takes 1,000 a day from this account: the rest is for login codes and answers
  atOnce: 25, // sent by one request of the page, which asks again until nobody waits
  stuckMinutes: 3, // a mail being sent for longer than this was cut off half way
  subject: 150, // letters
  body: 10_000, // letters
  templates: 50,
  keepDays: 180, // who got what is deleted after this
};
/** The scheduled mail (weeklymail.ts). It began as a weekly one and keeps that name in the code, the switches and the links in mails. */
export const WEEKLY = {
  // a name of its own under the domain, set up at Resend: what happens to this mail does not touch the login codes
  from: { name: "Nichedawn", address: "updates@news.nichedawn.com" },
  plan: { every: 7, first: "2026-12-28", hour: 9 }, // until the administrator sets it: days between two, the day of one, and the hour in Tokyo
  most: 30, // days between two at the longest: follow.ts reads back 40
  days: 3, // how many days in a row one of them may take to reach everybody
  perRun: 100, // people a day. Resend's free plan sends 100 a day, and one run of a Worker may ask D1 1,000 times (about 8 for each person)
  share: 0.05, // a user count that moved by this share since the last one is news
  leastUsers: 10, // and by this many users at least
  keepOffDays: 40, // that somebody had asked for it is kept this long after they turned it off
};
/**
 * Our own extension's id in the Chrome Web Store, "" until it has one. The Wins page shows it apart from what people sent
 * in, and only once the scan has read it in the store: the id can be filled in while the review still runs.
 */
export const OWN_EXTENSION = "";

/** Extensions sent in for the Wins page (wins.ts). words, by, site, reply: letters. */
export const WINS = {
  words: 280,
  by: 60,
  site: 200,
  reply: 2000,
  perDay: 3, // sent in by one person
  most: 60, // shown on the page
  keepDays: 90, // one that was not taken is deleted after this
};

/** My extensions (mine.ts). pro: how many somebody can have there until the administrator saves others at /app/admin/limits, most: the highest number there. near: days between two launches that count as the same time. enough: fewer than this say nothing. */
export const MINE = { pro: 20, most: 100, near: 3, enough: 100 };

/**
 * The listing check (listing.ts, notes.ts) and the check of a draft (draft.ts). found: extensions read to pick the others from. nameMax, shortMax, summaryMax: what Chrome takes
 * (developer.chrome.com/docs/extensions/reference/manifest). first: until an administrator saves others (listset.ts, /app/admin/listing). others: how many it compares
 * with. enough: of them, known in one part. every: asking for every site stands out when fewer than this many percent of them do. few: the same for one permission.
 * repeats: a word used more often in the description stands out; the store's rule on keyword spam says 5. slow, slowHosts: permissions that make a review longer, alone and with sites.
 */
export const LISTING = {
  words: 6, term: 60, found: 60, ratings: 5, staleDays: 180, nameMax: 75, shortMax: 12, summaryMax: 132,
  first: { others: 10, enough: 3, every: 50, few: 25, repeats: 5, slow: ["tabs", "downloads"], slowHosts: ["cookies", "webRequest"], off: [] } as ListSet,
  floor: { others: 3, enough: 2, every: 1, few: 1, repeats: 2 },
  top: { others: 20, enough: 20, every: 100, few: 100, repeats: 50, lines: 60 },
};

/**
 * The name check (naming.ts). shards: files of Chrome's names, perPart: Firefox's in one row of D1, most: letters that can be typed. letters: a name
 * this long can be a slip of the finger away from another. inside: a brand this long is found inside a longer word too ("YouTubeSaver").
 * atOnce: files read at the same time, so that a Worker holds a few and not all. slots: of the search (search.ts), eight bytes each in names/grams.bin.
 * first: until an administrator saves others (nameset.ts, /app/admin/names). words: a near name differs by so many words at most, and has this many users.
 */
export const NAMING = {
  shards: 60, atOnce: 6, slots: 1 << 17, perPart: 600, most: 150, letters: 6, inside: 7,
  first: {
    words: 2, users: 100,
    // written as their owners write them, as the better name takes them from here. Everyday words (Zoom, Teams, Word) are left out
    brands: ["Google", "Google Docs", "Google Sheets", "Google Slides", "Google Drive", "Google Maps", "Google Meet", "Google Calendar", "Google Translate", "Google Chrome", "Gmail", "YouTube", "NotebookLM",
      "Facebook", "Instagram", "WhatsApp", "Twitter", "TikTok", "LinkedIn", "Reddit", "Pinterest", "Snapchat", "Discord", "Telegram", "Slack", "Netflix", "Spotify", "Twitch", "Steam", "Roblox",
      "Amazon", "eBay", "Etsy", "AliExpress", "Shopify", "Walmart", "Airbnb", "PayPal", "Microsoft", "Microsoft Teams", "Outlook", "Firefox", "Mozilla", "Wikipedia",
      "GitHub", "GitLab", "Jira", "Trello", "Notion", "Figma", "Canva", "Adobe", "Photoshop", "Salesforce", "HubSpot", "WordPress", "Dropbox", "Evernote", "Grammarly", "Duolingo",
      "OpenAI", "ChatGPT", "Claude", "Anthropic", "Perplexity", "DeepSeek", "Midjourney", "Bilibili", "微信", "小红书", "抖音", "哔哩哔哩", "淘宝", "知乎", "微博"],
  } as NameSet,
  floor: { words: 0, users: 0 },
  top: { words: 3, users: 100_000_000, lines: 500, letters: 40 },
};

/**
 * New extensions that look like one on My extensions (alike.ts). shards: files the build writes. marks: the most one person can have marked or been told of.
 * perMail: told about one extension in one mail. first: until an administrator saves others (alikeset.ts, /app/admin/alike). days: how long ago the new one
 * was launched at most. words: its name differs by so many at most. alike: percent of the words of both descriptions that they share. Where every word
 * the names share is in the names of `common` extensions or more, alikeCommon takes its place.
 * Tried on 2026-12-25 with 21,134 extensions of 100 users or more against the 28,366 launched in 30 days: about 1 in 200 has one.
 */
export const ALIKE = {
  shards: 4, marks: 2000, perMail: 5,
  first: { on: true, days: 30, words: 1, alike: 40, common: 200, alikeCommon: 70 } as AlikeSet,
  floor: { days: 1, words: 0, alike: 20, common: 1, alikeCommon: 20 },
  top: { days: 60, words: 3, alike: 100, common: 100_000, alikeCommon: 100 },
};

/**
 * Many users and few ratings (few.ts). first: until an administrator saves others (fewset.ts, /app/admin/few). users: at least so many. share: its ratings
 * are at most so many percent of the median of the extensions with half to twice its users. others: the median is taken from so many at least, in its
 * category or else in the whole store. The build keeps what the lowest users and the highest share let in.
 * Counted on 2026-12-25: 504 of the 8,882 extensions with 10,000 users or more. Most are company and school software; a share of 10 finds 723, and 2 finds 297.
 */
export const FEW = {
  first: { on: true, users: 10_000, share: 5, others: 30 } as FewSet,
  floor: { users: 1000, share: 1, others: 10 },
  top: { users: 100_000_000, share: 20, others: 500 },
};

/**
 * Extensions by website (sites.ts, sitesmake.ts). first: until an administrator saves others (siteset.ts, /app/admin/sites). users, most: Few extensions lists a site
 * whose extensions have so many users together and are so many at most. ready: percent of the store that has to be read before that list opens. stale: days
 * without an update that are said of the biggest. grow: percent gained in growDays that counts as growing, with growUsers at least. wide: an extension that
 * names more sites than this is made for none of them (coupon finders, download helpers). skip: what extensions talk to, not what people visit.
 * publishers: a site one publisher alone asks for is mostly its own server. parts, partLeast: subdomains shown, and how many extensions ask for one of them.
 * bytes: of one packed row, as D1 takes 100,000 in a statement.
 */
export const SITES = {
  growDays: 30, growUsers: 10, goneDays: 90, panel: { top: 5, chances: 10, news: 5, rated: 90 }, publishers: 2, parts: 6, partLeast: 3, suggest: 8, perPage: 5000, bytes: 60_000,
  first: {
    users: 10_000, most: 10, ready: 95, stale: 365, grow: 5, wide: 10,
    skip: ["googleapis.com", "gstatic.com", "googleusercontent.com", "google-analytics.com", "googletagmanager.com", "doubleclick.net", "firebaseio.com", "firebaseapp.com", "cloudfunctions.net", "run.app",
      "amazonaws.com", "cloudfront.net", "cloudflare.com", "workers.dev", "jsdelivr.net", "ytimg.com", "ggpht.com", "googlevideo.com", "youtube-nocookie.com", "fbcdn.net", "cdninstagram.com", "twimg.com", "ttvnw.net", "jtvnw.net", "twitchcdn.net", "ext-twitch.tv", "live-video.net", "media-amazon.com", "licdn.com", "tiktokcdn.com", "akamaihd.net", "com.be", "unpkg.com", "sentry.io", "mixpanel.com", "amplitude.com", "posthog.com", "supabase.co", "herokuapp.com", "azurewebsites.net",
      "windows.net", "microsoftonline.com", "stripe.com", "paypal.com", "auth0.com", "gumroad.com", "lemonsqueezy.com", "extensionpay.com", "exchangerate-api.com"],
  } as SiteSet,
  floor: { users: 1000, most: 1, ready: 1, stale: 30, grow: 1, wide: 1 },
  top: { users: 100_000_000, most: 100, ready: 100, stale: 3650, grow: 1000, wide: 100, lines: 500, letters: 100 },
};

export const REQUESTS = {
  days: 7, // the promise: handled within this many days
  remindDays: 4, // an open one this old is mentioned to whoever runs the site, once a day
  undoDays: 30, // what was taken off the site can be put back whole for this long
  keepDays: 90, // a handled one is deleted after this
  words: 2000, // letters
  perDayPerVisitor: 5,
  perDayPerAddress: 3,
  perDay: 30, // from everyone: each one sends a mail
};

/** Where people write with a question about the site, their data or these terms (docs/legal). Sponsors have an address of their own. */
export const CONTACT = "support@nichedawn.com";

/** Sponsorships (sponsors.ts). first: the prices in US dollars until the administrator saves others at /app/admin/sponsors, and closed to everybody else until then. */
export const SPONSOR = {
  first: { on: false, places: { table: { price: 49, open: true }, rail: { price: 29, open: true }, blog: { price: 29, open: true }, github: { price: 19, open: false } }, all: { price: 89, open: true }, mail: 19, hides: ["day", "month", "year"] } as SponsorPrices,
  contact: "sponsor@nichedawn.com",
  days: 30, // one sponsorship
  leadDays: 5, // the first day that can be asked for: time to answer and to pay
  aheadDays: 120, // the last one
  answerDays: 2, // the promise: answered within this many working days
  payDays: 3, // a place is kept this long after a yes
  askDays: 7, // and this long while we wait for a change we asked for
  remindDays: 5, // before the end: go on?
  refundDays: 7, // the promise: the whole price back within this many days
  name: 24, line: 60, note: 1000, // letters
  url: 500, // letters
  logoBytes: 60_000, // the page makes it small before it is sent
  logoSize: 128, // pixels
  perPerson: 3, // asked for and not paid yet
  most: 100_000, // the highest price that can be set
  keepDays: 90, // one that came to nothing is deleted after this
  keepPaidDays: 730, // and one that was shown after this
};

/** The lengths of Pro that are sold one way, shortest first. */
export const plansOf = (s: ProPrices): ProPlan[] => (["day", "month", "year"] as const).filter((p) => !s.off?.includes(p));
export const sellsCredits = (s: ProPrices) => !s.off?.includes("credits");
/** Nichedawn Pro (pro.ts, prosub.ts). first: the prices, in yuan and (sub) in US dollars, until the administrator saves others at /app/admin/pro, and not sold to anybody else until then. */
export const PRO = {
  first: {
    on: false, credits: 33, day: 5, month: 60, year: 528, sub: { on: false, credits: 5, day: 1, month: 9, year: 79 },
    // an instant check can read pages of the store and a file is a copy of a list, so they take more. Feed readers ask by themselves, all day: they must not spend anything
    pack: { on: false, size: 200, most: 2000, days: 180, costs: { ...(Object.fromEntries(FEATURES.map((f) => [f, 1])) as Record<Feature, number>), check: 3, listing: 3, download: 10, feed: 0, weekly: 0 } },
  } as ProSale,
  days: { day: 1, month: 30, year: 365 } as Record<ProPlan, number>,
  refundDays: 7, // the promise: the whole price back within this many days, as long as no day went past Limits.member
  startDays: 7, // a single day is started within this many days of paying, or it is gone; until then it can be sent back
  lateDays: 7, // a subscription whose payment failed goes on this long
  taxCode: "txcd_10701400", // what we sell, for the taxes on a subscription: a website that gives information, for business
  payMinutes: 60, // how long Stripe's page can be paid on
  perDay: 10, // orders one person can start in 24 hours
  keepOpenDays: 30, // an order nobody paid is deleted after this
  most: 100_000, // the highest price that can be set
};

/** The free trial of a new account (trial.ts). first: until an administrator saves others at /app/admin/free. most: the most days that can be given. keepDays: how long a deleted account's trial is remembered, so that the same mailbox gets no second one. */
export const TRIAL = { first: { on: true, days: 7 } as TrialSet, most: 90, keepDays: 365 };

/** Credits (credits.ts). Their prices and what a use takes are set at /app/admin/pro, next to those of Pro. */
export const CREDITS = {
  // Japan's Payment Services Act leaves out prepaid value that can only be used within six months of being issued (Article 4 and Article 4,
  // paragraph 2 of its Cabinet Order). The shortest six months have 181 days, so mostDays must not grow. How long they last is set at
  // /app/admin/pro (pack.days), and each order keeps the days it was made with
  mostDays: 180,
  leastDays: 30, // fewer would be gone before most people have used them
  refundDays: 7, // the whole price back within this many days, as long as none of them was spent
  mostPacks: 100, // in one order, whatever is set
  mostCost: 1000, // the most one use can be set to take
  keepDays: 30, // what they were spent on is deleted this long after they are gone
  backMs: [1000, 3000, 8000], // waits before giving some back is tried again; the Worker has about 30 seconds after its answer
};

/** What the build writes where the terms say how many days credits last: an administrator sets it, so the Worker fills it in (pro.ts, withDays). */
export const DAYS_LEFT_OPEN = "CREDIT-DAYS";

/** Counting the site's own answers (traffic.ts). */
export const TRAFFIC = {
  flushMs: 5000, // counts are written together this long after the first of them
  faultsPerWrite: 20,
  keepDays: 90,
  steps: [5, 10, 25, 50, 100, 250, 500, 1000, 3000], // ms a database query took, in steps
  alarmShare: 0.01, // of a day's requests failing raises the alarm,
  alarmErrors: 20, // from this many on
  alarmFull: 0.8, // of what a plan includes
  // Workers Paid (developers.cloudflare.com/workers/platform/pricing and /email-service/platform/pricing), read 2026-12-22
  included: { size: 5e9, mail: 3000, rows: 25e9, requests: 10e6 },
};
