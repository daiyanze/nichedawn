---
title: How Nichedawn reads the Chrome Web Store every day
description: What the daily scan reads, how a new keyword is found in it, and what the numbers cannot tell you
---
Nichedawn looks for one thing: a phrase that suddenly turns up in the names of new Chrome extensions. When several people launch something called "export" for the same new product in the same week, a need has probably just appeared. This post explains how the scan finds those phrases, and where it can be wrong.

## Start from the full list

The Chrome Web Store publishes a sitemap with every extension in it, about four hundred thousand of them. The scan reads it once a day and compares it with the day before. That gives two lists: what is new, and what left.

Every new extension then has its public page read, for its name, users, rating, category and launch date. The scan says who it is (`{{userAgent}}`), opens at most {{connections}} connections at a time, and waits when the store asks it to. It never signs in.

The rest of the store is read again on a slower schedule. Extensions launched in the last {{refreshDaily}} days are read every day, and the oldest ones about every {{refreshCycle}} days.

## Find the words that are new

A phrase becomes a candidate when it keeps turning up in the names of new extensions and is rare in the names of older ones. "Tab manager" never qualifies, because the store has been full of tab managers for years. The name of a product that came out last week does.

For each candidate, the scan collects the extensions that carry the phrase and asks three questions:

- **Demand**: are people installing them, and how fast?
- **Room**: does one of them already own the phrase?
- **Timing**: how many days ago did the first one launch?

The answers become a call: **Build now**, **Watch** or **Skip**. For example, once a relevant extension has {{judge.takenUsers}} users, the keyword is taken and the call is Skip. Once the first extension is more than {{judge.lateDays}} days old, it is late, and the call is Skip again. The [User Manual](/app/method/verdict) lists every check in the order it runs.

Most keywords end as Skip. That is the expected result, since most phrases are already taken, crowded or too old by the time they repeat.

## What the numbers cannot tell you

- **User counts are rounded.** The store shows 1,000, then 2,000, so early growth looks like steps.
- **A new extension shows no users for its first few days.** A keyword can look quiet when it is only young.
- **Keywords come from names.** An extension that mentions a feature only in its long description is missed, even if it is a big one.
- **The thresholds are young.** They come from a handful of waves watched in late 2026, and they will change as results come in.

So search the store yourself before you build. A call tells you where to look first.

## Check it against the record

Every call is kept. The [Track record](/app/record) shows what happened to each flagged keyword 7, 30 and 90 days later, misses included. If you already have an idea, type it into [Check an idea](/app/check) and the same rules run on it.
