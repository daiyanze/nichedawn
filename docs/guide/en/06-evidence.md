---
title: Extensions<!--on publisher--> and Publishers<!--/on-->
group: Use the site
description: The whole store, not only the terms
---
# Extensions<!--on publisher--> and Publishers<!--/on-->

These pages look at the whole store, not only at the terms the scan found. Use them to check a call against what is actually happening.

<!--on lists|search-->
## Extensions

<!--on lists-->
[Extensions](/items) has four tabs, each a table:

- **All**: every extension the scan has read, the biggest first. <!--on search-->The box above it finds one by the words of its name, its id or its store address.<!--/on-->
- **New listings**: extensions that joined the store's list.
- **Left the store**: extensions that went missing from it.
- **Rising**: extensions whose latest user count is above the one before.

New listings and Left the store take a window of days, Rising an order; they appear next to the tabs. The tab, the window and the table's view all live in the address.

- Click a column name to sort by it.
- The boxes under the column names filter: words of a name, a smallest and a largest number, or days. A day filter takes `2026`, `2026-12` or `2026-12-05`.
- Turn the page at the bottom. Every list on this site has {{pageRows}} rows to a page, and a page is one use of the day: opening the list, turning the page, another order, another filter. Going back to a page you saw within the hour takes none.
<!--/on-->
<!--off lists-->
[Extensions](/items) finds an extension by the words of its name, its id or its store address.
<!--/off-->

<!--on extension-->
Click an extension for its own page: its store details and the user counts kept for it over time. When it has far fewer ratings than extensions of its size usually do, two bars hold its count against their median. It is no sign of anything by itself: extensions that a company or a school installs for people have few ratings too.
<!--/on-->
<!--/on-->

<!--on compare-->
## Compare extensions

Tick up to {{compareMax}} extensions in any list, then press **Compare** in the bar at the bottom. On an extension's own page, **Compare** starts with that one and offers similar ones. [The comparison](/compare) puts users, growth, ratings, updates and permissions side by side. Its address holds the choice, so you can share it.

**In-app purchases** is what the developer declares on the store page. "Not declared" does not mean free: many extensions charge on their own site. "Not known yet" means the scan has not read the page since it began to keep this, which takes about 14 days for the whole store.
<!--/on-->

<!--on signals-->
## Warning signs

[Warning signs](/signals) lists extensions with 10,000+ users that show a sign of trouble, one kind per tab:

- **Losing users**: 10% or more fewer users over 14 days or more.
- **New permissions**: permissions or sites it did not ask for before.
- **New publisher name**: the name on the store page changed, often a sale.
- **Falling rating**: down 0.2 or more over 14 days or more, with 50+ ratings. The biggest fall comes first, with a link to its reviews; the extension's own page says so too, whatever its size.
- **No update in a year**.
- **Still Manifest V2**: Chrome no longer runs these, so their users need a replacement.

These often come before an extension is sold, pulled or left behind, which is when its users look for another one. Most extensions are read every 14 days, so a sign can show up to two weeks late. The first four compare two readings of the same page, kept since 2026-12-22, so they fill in over the following weeks.
<!--/on-->

<!--on publisher-->
## Publishers

[Publishers](/devs) lists publishers that launched something in the last {{devsDays}} days, counted over the whole store. Publishers marked **Bulk launches** put out {{devsBulk}} or more extensions in that time with a median under {{devsBulkUsers}} users: usually spam, and the reason a term with many entrants can be called Suspected spam.

Click a publisher to see every extension of theirs.
<!--/on-->
