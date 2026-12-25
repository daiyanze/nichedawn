/**
 * The numbers the Method pages (docs/guide/<lang>/*.md) write as {{name}}, taken from the code that uses them, so
 * the pages cannot drift from the rules. The build fills them in (lean/docs.ts); a name not listed here fails it.
 * Also where the sections of the old one-page Method now live. No DOM in this file: the build and the tests read it.
 */
import { COMPARE_MAX } from "../../src/compare";
import { RULE_IDS } from "../../src/draft";
import { CONTACT, CREDITS, DAYS_LEFT_OPEN, DEVS, FATE, MINE, JUDGE, LIMITS, LIST, LOGIN, MAILING, PRO, RECORD, REFRESH, REQUESTS, WINS, SCAN, TRAFFIC, USER_AGENT, SPONSOR, WEEKLY } from "../../src/config";
import { NEW_DAYS } from "../../src/score";

const n = (v: number) => v.toLocaleString("en-US");

export function docVars(): Record<string, string> {
  const v: Record<string, string> = {
    userAgent: USER_AGENT,
    connections: n(SCAN.connections),
    matchCap: n(SCAN.matchCap),
    fateEnough: n(FATE.enough),
    fateFrom: FATE.from,
    followedTerms: n(SCAN.maxFollowed),
    followedItems: n(SCAN.maxFollowedItems),
    mineNear: n(MINE.near),
    mineEnough: n(MINE.enough),
    draftRules: n(RULE_IDS.length),
    compareMax: n(COMPARE_MAX),
    keepRunsDays: n(SCAN.keepRunsDays),
    newDays: n(NEW_DAYS),
    refreshDaily: n(REFRESH.tiers[0][0]),
    refreshMid: n(REFRESH.tiers[1][0]),
    refreshMidEvery: n(REFRESH.tiers[1][1]),
    refreshCycle: n(REFRESH.cycleDays),
    refreshMax: n(REFRESH.max),
    checkpoints: RECORD.checkpoints.join(", "),
    devsDays: n(DEVS.days),
    devsBulk: n(DEVS.bulkLaunches),
    devsBulkUsers: n(DEVS.bulkMedianUsers),
    sessionDays: n(LOGIN.sessionDays),
    usesDays: n(LOGIN.keepUsesDays),
    visitorDays: n(LIMITS.keepVisitorDays),
    rowsDays: n(LIMITS.monthDays),
    pageRows: n(LIST.rows),
    trafficDays: n(TRAFFIC.keepDays),
    requestDays: n(REQUESTS.days),
    requestKeepDays: n(REQUESTS.keepDays),
    winDays: n(WINS.keepDays),
    undoDays: n(REQUESTS.undoDays),
    sponsorDays: n(SPONSOR.days),
    sponsorRefundDays: n(SPONSOR.refundDays),
    sponsorKeepDays: n(SPONSOR.keepDays),
    sponsorPaidDays: n(SPONSOR.keepPaidDays),
    proRefundDays: n(PRO.refundDays),
    proStartDays: n(PRO.startDays),
    proLateDays: n(PRO.lateDays),
    proOpenDays: n(PRO.keepOpenDays),
    creditDays: DAYS_LEFT_OPEN,
    creditRefundDays: n(CREDITS.refundDays),
    creditKeepDays: n(CREDITS.keepDays),
    mailDays: n(MAILING.keepDays),
    weeklyOffDays: n(WEEKLY.keepOffDays),
    weeklyShare: `${WEEKLY.share * 100}%`,
    contact: CONTACT,
    issues: "https://github.com/daiyanze/nichedawn/issues/new",
    repo: "https://github.com/daiyanze/nichedawn",
  };
  for (const [k, x] of Object.entries(JUDGE)) if (typeof x === "number") v[`judge.${k}`] = n(x);
  return v;
}

/** The sections of the old one-page Method, by their #anchor: where each lives now. */
export const OLD_ANCHORS: Record<string, string> = {
  source: "data", terms: "data#terms", verdict: "verdict", status: "status", score: "status#score",
  tags: "status#tags", limits: "limits", removal: "removal",
};
