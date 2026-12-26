---
title: Before you submit a Chrome extension, check these things
description: What stops the upload, what gets an extension refused and what makes the review longer, from Google's own pages
---
Three things can go wrong when you send an extension to the Chrome Web Store. The upload can fail, the review can refuse it, or the review can take a long time. Most of the causes are visible in your files before you send anything.

This list comes from Google's documentation as we read it in December 2026, with links to each page.

## What stops the upload

These are mistakes in `manifest.json` or the zip, and most are quick to fix.

- **Manifest V2.** The store takes only [Manifest V3](https://developer.chrome.com/docs/extensions/develop/migrate/manifest). Old keys often stay behind after a move: `browser_action` is now `action`, `background.scripts` is now `background.service_worker`, and sites go in `host_permissions` instead of `permissions`.
- **Comments.** Chrome reads a manifest with comments in it, so it works on your machine. The store may answer ["Cannot parse the manifest"](https://developer.chrome.com/docs/webstore/prepare).
- **The manifest is in a folder.** It has to be at the top level of the zip. Zipping the folder instead of its contents is the usual reason.
- **Text that is too long.** The name can have 75 characters and the [summary](https://developer.chrome.com/docs/extensions/reference/manifest/description) 132. The summary is the `description` in the manifest, in plain text without HTML.
- **The version number.** It is [one to four whole numbers](https://developer.chrome.com/docs/extensions/mv3/manifest/version) with dots between them, such as `1.0.2`. Every upload needs a higher one than the last, also when you only fix a typing mistake.
- **Icons.** You need one of [128 × 128](https://developer.chrome.com/docs/extensions/reference/manifest/icons). Use PNG, since SVG and WebP don't work.

The name and the summary can't be changed in the dashboard after the upload. For those you need a new version and a new zip.

## What gets it refused

Google describes the reasons on its [troubleshooting page](https://developer.chrome.com/docs/webstore/troubleshooting). Each has a code name, such as Purple Potassium, which you will see in the email. These are the ones you can check yourself:

**Permissions you don't need** (Purple Potassium). Two are often asked for without a reason:

- `tabs` is only for reading the address, title or icon of a tab. Opening, closing or moving tabs works without it.
- `activeTab` adds nothing if you already have access to every site.

Asking for something because you may need it later is not a reason either. Add it in the version that uses it.

**Code from outside** (Blue Argon). Everything that runs has to be in the package. A script from a CDN is enough to be refused, and so is a string fetched from a server and passed to `eval()`. Loading data from a server is fine.

**It doesn't work** (Yellow Magnesium). The reviewer tries the package you sent. A missing file or a path with the wrong capitals can work on your computer and fail there. Install the zip you are about to upload, in a clean Chrome profile, and use it once.

**An incomplete store page** (Yellow Zinc). It needs a description, an icon and screenshots, and they have to match what the extension does.

**Repeated keywords** (Yellow Argon). Using the same word more than five times in a way that isn't natural [counts as spam](https://developer.chrome.com/docs/webstore/program-policies/listing-requirements). So does a long list of sites or brands.

**No privacy policy** (Purple Lithium). If you handle people's data, you need one. The link goes in its own field in the dashboard. Putting it in the description doesn't count.

**More than one purpose** (Red Magnesium and others). A coupon finder that also changes the new tab page is two extensions.

## What makes the review longer

Google says most reviews are done [within a few days](https://developer.chrome.com/docs/webstore/review-process), and that some take a few weeks. It looks more closely at:

- new developers and new extensions
- access to every site, and powerful permissions
- a lot of code, or code that is hard to read
- big changes since the last version
- an extension that was refused or warned before

You can't do anything about being new. Access to sites is often the easiest to cut: name the sites if there are only a few, or use `activeTab` if the extension works when someone clicks it.

Don't promise a launch date before it has been approved. If it has been pending for more than three weeks, Google asks you to contact developer support.

## If it is refused

Read the code name in the email and look it up on the troubleshooting page, which lists common causes and fixes. If you think the reviewer is wrong, you can appeal from the developer dashboard. Go through everything on this list before you send it again, because reviews can take longer after a refusal.

## Check your files

[Check a listing](/app/mine/check) goes through {{draftRules}} of these rules. Paste your manifest and it marks the lines to look at, with a link to Google's page for each. This happens in your browser, and the manifest isn't sent anywhere. You need to log in, and a free account is enough.

It doesn't see your code, your screenshots or the dashboard's privacy form, so an extension without a single remark can still be refused.
