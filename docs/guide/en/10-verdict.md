---
title: "The call: Build now, Watch or Skip"
group: How it works
description: The checks behind every call, in the order they run
---
# The call: Build now, Watch or Skip

## The checks

The checks run in this order; the first one that applies decides.

| Check | Result |
| --- | --- |
| A restricted category (downloaders, DRM, VPN and ad blocking, bulk social scraping) | Skip |
| A relevant extension already has {{judge.takenUsers}}+ users | Skip: taken |
| {{judge.spamMinEntrants}} or more new entrants with a median under {{judge.spamMedianUsers}} users | Skip: suspected spam |
| {{judge.crowdedEntrants}} or more new entrants and a leader over {{judge.crowdedLeader}} users | Skip: crowded |
| First entrant more than {{judge.lateDays}} days old, or more than {{judge.freshDays}} days old with a leader over {{judge.lateLeader}} users | Skip: late |
| After {{judge.freshDays}} days, followers gain under {{judge.followerPace}} users a day | Skip: the window is closed |
| First entrant at most {{judge.freshDays}} days old, and the leader gains {{judge.leaderPace}}+ a day or the entrants have {{judge.minSignalUsers}}+ users together | **Build now** |
| A score of 30 or more | **Watch** |

A term that needs hardware to test is never more than Watch.

## The start checklist {#checklist}

On <!--on today-->Today and on <!--/on-->a term's page the same rules are shown as a checklist. The first four must all hold for Build now:

1. **New**: the first entrant is at most {{judge.freshDays}} days old.
2. **People install**: the leader gains {{judge.leaderPace}}+ users a day, or the entrants have {{judge.minSignalUsers}}+ users together.
3. **Nobody owns it**: no extension with the term has {{judge.takenUsers}}+ users.
4. **Real, not crowded**: no spam pattern, and fewer than {{judge.crowdedEntrants}} entrants.

The last two make a good moment better:

5. **Followers grow too**: the best follower gains {{judge.followerPace}}+ users a day, so there is room for more than one.
6. **Leader is weak**: a low rating, few ratings, no update in a long time, or no website, so it can be overtaken.

## Why these numbers

The thresholds come from a handful of waves watched in the store in late 2026.<!--on record--> They will be tuned against the [Track record](/record).<!--/on--> Every number on this page is read from the code that makes the call, so this page changes when the rules do.
