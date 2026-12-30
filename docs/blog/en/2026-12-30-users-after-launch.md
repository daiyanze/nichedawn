---
title: Four users after three weeks. Is that normal?
description: How many users Chrome extensions have a week, a month and a year after launch, from 331,333 extensions. The median, the top quarter and the top tenth at each age.
---

Yes. Of the 5,734 extensions we found that had been in the Chrome Web Store for 18 to 24 days, half had 4 users or fewer. One in five had reached 10. One in 44 had reached 100.

On its own a user count says very little. You need to know what other extensions had at the same age. So we took the launch date of 331,333 extensions, the user count on their store page, and the day we read that page, and sorted them by age. 192,482 of them were less than a year old.

## What the others have at your age

| Time since launch | Median | Top quarter from | Top tenth from |
| --- | --- | --- | --- |
| Under 1 week | 1 | 2 | 4 |
| 1–2 weeks | 3 | 5 | 9 |
| 2–4 weeks | 4 | 8 | 19 |
| 1 month | 6 | 13 | 37 |
| 2 months | 7 | 19 | 63 |
| 3–5 months | 9 | 26 | 101 |
| 6–8 months | 10 | 35 | 159 |
| 9–11 months | 12 | 51 | 244 |

The last column is the one we'd keep. Nineteen users doesn't feel like much, but at three weeks it puts you in the top tenth. At nine months the same nineteen is only somewhat better than the middle.

The median barely moves. It is 4 in the first month and 12 near the end of the first year, which is less than one more user a month. The top tenth goes from 19 to 244 over the same time. Whatever happens to the few that take off, the typical extension doesn't share in it.

![Share of extensions with under 10, 10–99, 100–999 and 1,000 or more users, by time since launch. Under 10 falls from 98% in the first week to 44% at 9–11 months](../img/first-year-age-en.png)

A thousand users in the first month is rare: 0.4% of those 2 to 4 weeks old have it, about one in 240. By 9 to 11 months it is 3.5%. And at that age 44% are still under ten.

## If the page shows no number at all

Wait a few days before you worry. Of the extensions we read one day after launch, 98% showed no user count. Two days after launch it was 30%. The figure doesn't fall smoothly from there, and among extensions two to four weeks old it was still 19%.

We counted a missing number as zero. That is our reading of it, and Google doesn't say on the page what it means. If some of those extensions do have users, the medians above are a little too low, most of all in the first two weeks.

## From three months on, more of them shrink than grow

The table compares different extensions at different ages. It can't show whether any single one is growing. For that we need the same extension twice, and since 16 December we have read many of them twice, six to eight days apart. We took those that started with 1 to 999 users, because above 1,000 the store rounds the number and a small change disappears.

![A week later, by time since launch: more users, the same, or fewer. More users falls from 89% in the first week to 24% after a year or more](../img/first-year-week-en.png)

In the first week, 89% had more users at the second reading. Between one and four weeks it was 49%. From three months on, more of them were losing users than gaining them, and among those over a year old 60% had fewer than a week before.

How can a user count go down? It isn't a total of everyone who ever installed. People remove extensions, and once those leaving outnumber those arriving, the number falls. Early on there is hardly anyone to leave.

What exactly Google counts is less clear. We looked at its [page about the numbers in the developer dashboard](https://developer.chrome.com/docs/webstore/metrics) and found no definition of the figure on the public page. Developers [on Google's extensions forum](https://groups.google.com/a/chromium.org/g/chromium-extensions/c/ikDay6v77yY) describe it as the number of browsers that checked for an update within seven days, which would include people who switched the extension off. Nobody from Google confirmed that in the thread.

If they are right, a quiet week lowers the count too, and our readings run through Christmas. That does show. For extensions 6 to 11 months old, 43% were down when the second reading came by 26 December, and 57% when it came on 28 December or later. An ordinary week in March would probably look kinder. In both halves, though, extensions past three months were shrinking more often than growing, and younger ones the reverse. We wouldn't lean on the exact percentages until we have measured a normal month.

## Do the ones that keep updating do better?

They have more users. Among extensions 6 to 11 months old, 41% had their last update within a day of launch. Their median is 6 users, and 7% of them have reached 100. For those still being updated three months or more after launch, the median is 32 and 31% have reached 100.

It would be convenient to stop there and say: keep updating. But the arrow may well point the other way. Someone with 300 users gets bug reports and a reason to open the project again, and someone with 4 gets silence. This data can't separate the two. What it does say is that many of the extensions at the bottom of the table are ones nobody has touched since the day they went up, so if you are still working on yours, the median is a low bar.

## What to do with your own number

Find your row, then look at the direction.

- **Under two weeks old:** the number says almost nothing yet. With a median of 3, one friend installing it moves you up the table. Check that the extension works on a computer that isn't yours.
- **Three or four weeks old and under 5:** you are with about half of the others. Most people have probably never seen it, so before you add features, look at the impressions in the developer dashboard, which count how often it was seen in the store. We looked at whether [launching early](./2026-12-23-does-launching-early-matter.md) helps with that.
- **Two months old with 19 users or more:** you are in the top quarter, and somebody wants this. Twenty is also few enough that you can ask them what they use it for.
- **Older than three months and slowly falling:** so are many others of that age. A falling count means people leave faster than new ones come, and those are two separate problems. The dashboard reports installs and uninstalls separately, so look there first.

These are readings of a table, and we haven't tested them on anyone. An extension made for the forty people in your company is finished at forty users, whatever the top tenth is doing.

If yours is already in the store, [My extensions](/app/mine) compares it with those launched around the same date, so you don't have to look up a row here. You need an account for that, and the [pricing page](/pricing) says what comes with one. How users are spread over the whole store, by category and launch year, is in [an earlier post](./2026-12-23-how-many-users.md).

## Where these numbers fall short

The pages were read between 16 and 30 December 2026, and age is counted up to the day each one was read. Themes and listings without a category are left out.

Extensions that were removed from the store are missing. If the ones that fail are removed more often, then the older rows look better than they should, and the real climb from 4 to 12 is flatter still.

And the 9-month row isn't the 1-month row eight months later. Those extensions launched in early 2026, into a different store with different competition. To know what becomes of an extension that has 4 users today, we'd have to follow it for a year. We only started in December, so ask us again at the end of 2027.
