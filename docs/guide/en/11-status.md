---
title: Status, score and tags
group: How it works
description: The stage a term is in, the early score, and the facts shown as tags
---
# Status, score and tags

## Status

Every term has a status whatever the call: it says what stage the term is in.

| Status | Meaning |
| --- | --- |
| New | the first entrant is at most {{newDays}} days old |
| Heating | the leader or another new extension is growing |
| Crowded | {{judge.crowdedEntrants}} or more new entrants already |
| Taken | an extension with {{judge.takenUsers}}+ users holds the term |
| Suspected spam | many new entrants, almost no users |
| Dormant | no new entrants, or nothing is growing |

A niche usually moves from New to Heating, then to Crowded or Taken.<!--on terms--> The Lanes view of [Explore](./04-explore.md) shows terms in that order.<!--/on-->

## Early score (0–100) {#score}

Three parts added up, for every term. Skipped terms have a score too, so any two terms can be compared.

| Part | Points | How |
| --- | --- | --- |
| How early | 0–40 | 40 when the first entrant has just appeared, falling to 0 at day {{judge.lateDays}} |
| Leader growth | 0–40 | 40 when the leader gains {{judge.leaderPace}}+ users a day, less in proportion below that |
| Room for followers | 0 or 20 | nobody has followed yet, or the best follower gains {{judge.followerPace}}+ users a day |

A high score means early and people are installing. It does not promise an outcome<!--on record-->: the [Track record](/record) shows what happened to earlier calls<!--/on-->.

## Tags

Tags state facts, not opinions:

- **Restricted category**: the store or its rules make this kind of extension hard to publish.
- **Needs a device**: it cannot be tested without hardware, so it is never more than Watch.
- **One publisher only**: every entrant comes from the same publisher.
- **No follower yet**: only the first entrant is there.
- **Followers growing** or **followers stuck**: whether the ones after the first are gaining users.
