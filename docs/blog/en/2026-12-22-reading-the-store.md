---
title: How Nichedawn reads the Chrome Web Store every day
description: What the daily scan reads, how a new keyword turns up in it and what you can't tell from the numbers
updated: 2026-12-25
---
When several people launch an extension called "export" for the same new product in the same week, a need has probably just appeared. That's what Nichedawn looks for every day: phrases that suddenly turn up in the names of new Chrome extensions.

## First, the full list

The Chrome Web Store publishes a sitemap with every extension in it, about four hundred thousand of them. We read it once a day and compare it with the day before, which tells us what is new and what has gone.

The next part is just legwork. The scan opens the public page of every new extension and writes down the name, users, rating, category and launch date. It says who it is (`{{userAgent}}`) and opens at most {{connections}} connections at a time. When the store asks it to wait it waits, and it never signs in.

Nobody can reread the other few hundred thousand every day, so those are on a slower schedule. REREAD-PLAN-EN

## Then the words that are new

If a phrase keeps turning up in the names of new extensions and is rare in the older ones, it becomes a candidate. "Tab manager" will never make it because the store has been drowning in tab managers for years. The name of a product that came out last week does.

For each candidate the scan collects the extensions with that phrase in their name and asks three questions:

- **Demand**: are people installing them, and how fast?
- **Room**: does one of them already own the phrase?
- **Timing**: how many days ago did the first one launch?

Out of that comes a call: **Build now**, **Watch** or **Skip**. If a relevant extension already has {{judge.takenUsers}} users then the keyword is taken and it's a Skip. If none of the new extensions is gaining users that's a Skip too. The [User Manual](/app/method/verdict) lists every check in the order it runs.

You'll notice that most keywords end up as Skip. We're not trying to spoil anyone's fun. By the time a phrase starts repeating, somebody usually owns it already or the crowd got there first.

## What you can't tell from the numbers

The store rounds its user counts. It shows 1,000 and then 2,000, so early growth on a chart looks like a staircase. For the first few days a new extension doesn't show any users at all, so a keyword that looks dead may only be young.

We also only go by names. If an extension mentions a feature somewhere in its long description and nowhere else we'll miss it, however big it is.

And the thresholds are young themselves. They come from replaying the past year with estimated user counts and they'll change as results come in.

So search the store yourself before you build anything. A call can tell you which keyword to look at first but it can't make the decision for you.

## We can't hide the misses

Every call we make is kept. The [Track record](/app/record) shows what became of each flagged keyword 7, 30 and 90 days later, including the ones we got wrong.

If you already have an idea you can type it into [Check an idea](/app/check) and the same rules will run on it.
