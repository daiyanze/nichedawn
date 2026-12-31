---
title: An extension with a million users disappeared. What can its author still do?
description: A Chrome extension with a million users has dropped out of the store. We read Google's rules and counted how many left and how many came back in 12 days.
---

On 20 December we read the page of an extension with 1,000,000 users. It had been in the Chrome Web Store for well over ten years and had last been updated in late November. By the 22nd it was gone from the store's list. When we opened its page again on the 31st it was empty and didn't even show a name.

We searched once and found no explanation. An author pulling an extension and Google taking it down look exactly the same from outside.

Suppose Google did take it down. What can the author still do?

## There are probably a few weeks left

According to Google's [notes on the review process](https://developer.chrome.com/docs/webstore/review-process), it depends on how serious the problem is. For a minor one you get a warning and 7 to 30 days to fix it, and the extension stays up in the meantime. A serious one comes down immediately. Malware is the worst case and the developer isn't even told (if it really is malware, fair enough).

People who already have the extension can go on using it after that. Only if nothing has been fixed after several weeks does Chrome switch it off and tell them it broke the rules. They can switch it back on themselves, unless it was malware.

So unless it's malware the author probably has a few weeks. Google says most takedowns aren't permanent. You fix the problem, submit the extension again and it comes back if it passes the review.

What the author can't do in those weeks is tell anyone what happened. The store shows a developer how many people have the extension and never who they are. And where would those people go to look for the author? If there was never a contact address in the extension or anywhere else, all they have is the store page, and right now that page is empty. In that case, after more than ten years in the store, the author can't reach a single one of those million people.

## How many came back

Every day we compare the store's full list with the one from the day before. From 20 to 31 December extensions dropped off it 1,886 times, a bit over 150 a day. But 12,614 new ones arrived in the same 12 days, so you'd never guess from the total that so many were on their way out.

By the 31st, 92 had come back, and 47 of those were only away for a day. The largest has 50,000 users. The count will probably go up, since the ones that left at the end of the month have hardly had time to return.

Some never really left. We picked 150 of the missing extensions at random and opened their pages, and 15 were still there looking perfectly fine. Most likely the author had switched them to [unlisted](https://developer.chrome.com/docs/webstore/cws-dashboard-distribution). The store doesn't list an extension like that but anyone with the link can still install it. We also opened all 79 of the missing ones that had 1,000 users or more, and three of them were like that. The largest has 600,000 users.

## A lot of users won't keep you safe

Most of the ones that disappeared were tiny. We had read the pages of 1,588 of them and the one in the middle had 5 users. But most of the store is tiny too, so the fair comparison is per 10,000 extensions of the same size.

| Users | Extensions | Gone per 10,000 in nine days |
| --- | ---: | ---: |
| Under 10 | 195,787 | 37 |
| 10–99 | 127,430 | 26 |
| 100–999 | 54,180 | 21 |
| 1,000–9,999 | 20,809 | 26 |
| 10,000 or more | 8,653 | 21 |

Extensions with fewer than 10 users do go more often. But once you have a hundred, growing to ten thousand doesn't lower the rate any further, so there's not much comfort in a big user count.

How long an extension has been in the store matters more.

![How many of every 10,000 extensions disappeared in the nine days from 23 to 31 December, by time since launch: 113 for those under a week old, 11 for those over three years](../img/gone-by-age-en.png)

Extensions less than a week old disappeared at ten times the rate of those over three years old. Most of the drop comes early: for extensions between three months and a year old the figure is already down to 30 per 10,000. We don't know yet why the gap is that wide.

(The chart and the table only cover 23 to 31 December because we hadn't yet read the pages of some that went earlier. Themes are included. Extensions that came back aren't.)

## One account can go all at once

On 21 December a single publisher lost 20 extensions, most of them small helpers for ChatGPT. That publisher has nothing left in the store. It isn't always the whole lot, though. One publisher of wallpapers lost 14 in a day and still has 111.

There were 36 publishers that lost at least three on the same day, and 16 of them ended up with none. Who deletes everything they've made in one day? Our guess is that for many of them something happened to the whole account, though some authors may simply have had enough.

If it was the account, then one extension that breaks the rules can take the others down with it. That's worth remembering before you use one of yours to see how much you can get away with.

## What you can do now

While your extension is still up, put a website or an email address inside it or somewhere else outside the store. Once the store page goes, the contact details on it go too.

Then check which email address your developer account uses, because that's where the warnings are sent. If it's one you haven't opened in years, change it.

And if yours has already been taken down, go through [the list we wrote earlier](./2026-12-25-before-you-submit.md) before you submit it again.

We'll keep checking on that first extension and add a line here if it comes back.
