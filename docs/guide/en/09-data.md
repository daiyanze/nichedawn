---
title: Where the data comes from
group: How it works
description: What the scan reads each day, and what a term is
---
# Where the data comes from

## The daily scan

Once a day the scan reads the Chrome Web Store's public sitemap, which lists every extension's id and the start of its name. Compared with the day before, that gives the extensions that are new and the ones that left. Each new extension's public detail page is then read: name, users, rating, category, launch date.

Requests carry the scan's own name, `{{userAgent}}`, run at most {{connections}} at a time, and wait when the store asks them to. Nothing is read that needs an account.

<!--on reports-->The [Scan log](/stats) shows every run: when it started, how many extensions were new, and anything that went wrong.<!--/on-->

## What a term is {#terms}

A phrase that keeps turning up in the names of new extensions, and rarely in the names of older ones, becomes a candidate term. For each term the scan finds the extensions across the store whose name has it (at most {{matchCap}} are read per term, newest first). Those extensions are the evidence for the term.

<!--on following-->Terms that people with an account [follow](/following) are checked too, when at least one extension uses them. Nothing in the results says which these are or who follows them.<!--/on-->

- The **first entrant** is the oldest of them that is still new; the term's age counts from its launch.
- The **leader** is the one with the most users.
- **Followers** are the others that came after the first.

Whoever runs the scan can connect a second source that adds extensions to a term.<!--on reports--> Days that used it are marked in the scan log.<!--/on-->

## Re-reading the store

About four hundred thousand extensions are not all read every day. Ones launched in the last {{refreshDaily}} days are read again every day, ones launched in the last {{refreshMid}} days about every {{refreshMidEvery}} days, the rest about every {{refreshCycle}} days, at most {{refreshMax}} pages a day. The date next to a number is the day it was read.
