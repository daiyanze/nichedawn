---
title: "The call: Build now, Watch or Skip"
group: How it works
description: The checks behind every call, in the order they run
---
# The call: Build now, Watch or Skip

## The checks

What decides is whether people install the new extensions of a term. A new extension is **growing** when it has the term in its name, launched in the last 120 days, has {{judge.growUsers}}+ users, and gained {{judge.followerPace}}+ of them a day on average since its launch.

The checks run in this order; the first one that applies decides.

| Check | Result |
| --- | --- |
| A restricted category (downloaders, DRM, VPN and ad blocking, bulk social scraping) | Skip |
| An extension from before the last 120 days already has {{judge.takenUsers}}+ users | Skip: taken |
| {{judge.spamMinEntrants}} or more new extensions with a median under {{judge.spamMedianUsers}} users, and fewer than {{judge.growPublishers}} publishers with a growing one | Skip: suspected spam |
| No new extension is growing | Skip |
| Growing extensions from {{judge.growPublishers}} or more publishers, and the first new extension is at most {{judge.lateDays}} days old | **Build now** |
| At least one is growing | **Watch** |

Three things hold a term back from Build now to Watch:

- A new extension already has {{judge.takenUsers}}+ users. When nothing else is growing beside it, the call is Skip: taken.
- Most of the new extensions have almost no users, although some are growing.
- It needs hardware to test.

## The start checklist {#checklist}

On <!--on today-->Today and on <!--/on-->a term's page the same rules are shown as a checklist. The first four must all hold for Build now:

1. **People install**: at least {{judge.growPublishers}} publishers have a growing extension.
2. **Still early**: the first new extension is at most {{judge.lateDays}} days old.
3. **Nobody owns it**: no extension with the term has {{judge.takenUsers}}+ users.
4. **Real extensions**: no spam pattern.

The last two make a good moment better:

5. **Followers grow too**: the best follower gains {{judge.followerPace}}+ users a day, so there is room for more than one.
6. **Leader is weak**: a low rating, few ratings, no update in a long time, or no website, so it can be overtaken.

## Why these numbers

The rules were run over the past year week by week: 48 weeks, 1,405 terms. Then we looked at the extensions that launched in the 30 days after each call, and how many of them have 1,000 users today.

| Call | Launched after it | Reached 1,000 users |
| --- | ---: | ---: |
| Build now or Watch | 102 | 13 (12.7%) |
| Skip | 740 | 27 (3.6%) |

About 2% of all extensions of the same age have 1,000 users. Read this with care:

- Most launches stay small, also after Build now. The call says where people are installing, not that yours will be installed.
- Build now did no better than Watch at reaching 1,000 users: 5 of 43 and 10 of 90. A term can move from one to the other, so some launches count for both.
- The store shows no past user counts. They were estimated as steady growth. If early growth is slower than that, the difference shrinks to 8.0% and 4.7%, which can be chance.
- Extensions that left the store are missing.

## Versions of the rules {#versions}

This is version {{judge.rule}} of the rules. Version 1, used until December 2026, called Build now only in the first 4 days and skipped every term after 14 days. Over the past year it would not have called a single term Build now. Its calls stay as they were published<!--on record-->, and the [Track record](/record) counts each version on its own<!--/on-->.

The thresholds on this page are read from the code that makes the call, so they change when the rules do.
