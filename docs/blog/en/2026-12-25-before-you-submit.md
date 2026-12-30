---
title: Before you submit a Chrome extension, check these things
description: What stops the upload, what gets an extension refused and what drags out the review, from Google's own pages
---
You've finished the extension and send it off to the Chrome Web Store. Now three things can go wrong: the upload fails, the review refuses it or the review just never seems to end. Luckily you can spot most of the causes in your files before you send anything.

This all comes from Google's documentation as we read it in December 2026, with links to each page.

## It won't even upload

These are mistakes in `manifest.json` or the zip and most are quick to fix.

- **Manifest V2.** The store only takes [Manifest V3](https://developer.chrome.com/docs/extensions/develop/migrate/manifest) now. Old keys often get left behind after a move: `browser_action` is now `action`, `background.scripts` is now `background.service_worker`, and sites go in `host_permissions` instead of `permissions`.
- **Comments.** Chrome reads a manifest with comments in it, so it works perfectly on your machine. Then the store may answer ["Cannot parse the manifest"](https://developer.chrome.com/docs/webstore/prepare).
- **The manifest is in a folder.** It has to be at the top level of the zip. Usually someone zipped the folder instead of what's inside it.
- **Text that is too long.** The name can have 75 characters and the [summary](https://developer.chrome.com/docs/extensions/reference/manifest/description) 132. The summary is the `description` in the manifest, in plain text without HTML.
- **The version number.** It is [one to four whole numbers](https://developer.chrome.com/docs/extensions/mv3/manifest/version) with dots between them, such as `1.0.2`. Every upload needs a higher one than the last even if all you did was fix a typo.
- **Icons.** You need one of [128 × 128](https://developer.chrome.com/docs/extensions/reference/manifest/icons). Use PNG, since SVG and WebP don't work.

You can't change the name or the summary in the dashboard after the upload. One wrong letter means a new version and a new zip, so read them twice before you send it.

## What gets it refused

Google describes the reasons on its [troubleshooting page](https://developer.chrome.com/docs/webstore/troubleshooting) and gives each one a code name. An email about Purple Potassium sounds like chemistry homework but it just means you asked for permissions you don't need. These are the ones you can check yourself:

**Permissions you don't need** (Purple Potassium). Two are often asked for without a reason:

- `tabs` is only for reading the address, title or icon of a tab. Opening, closing or moving tabs works without it.
- `activeTab` adds nothing if you already have access to every site.

"We might need it later" isn't a reason either. Add it in the version that uses it.

**Code from outside** (Blue Argon). Everything that runs has to be in the package. A script from a CDN is enough to be refused and so is a string fetched from a server and passed to `eval()`. Loading data from a server is fine.

**It doesn't work** (Yellow Magnesium). The reviewer tries the package you sent. A missing file or a path with the wrong capitals can work on your computer and fall over on theirs, and "works on my machine" won't get you far here. Install the zip you're about to upload in a clean Chrome profile and use it once from start to finish.

**An incomplete store page** (Yellow Zinc). It needs a description, an icon and screenshots, and they have to match what the extension does.

**Repeated keywords** (Yellow Argon). Using the same word more than five times in a way that isn't natural [counts as spam](https://developer.chrome.com/docs/webstore/program-policies/listing-requirements). So does a long list of sites or brands.

**No privacy policy** (Purple Lithium). If you handle people's data you need one. The link goes in its own field in the dashboard and putting it in the description doesn't count.

**More than one purpose** (Red Magnesium and others). A coupon finder that also changes the new tab page is two extensions.

## Why is mine taking so long?

Google says most reviews are done [within a few days](https://developer.chrome.com/docs/webstore/review-process) and that some take a few weeks. It looks more closely at:

- new developers and new extensions
- access to every site, and powerful permissions
- a lot of code, or code that is hard to read
- big changes since the last version
- an extension that was refused or warned before

There's nothing you can do about being new. Everyone has a first time. Access to sites is often the easiest to cut: name the sites if there are only a few or use `activeTab` if the extension works when someone clicks it.

Whatever you do, don't promise anyone a launch date before it's been approved. If it has been pending for more than three weeks Google asks you to contact developer support.

## If it does get refused

Look at the code name in the email and find it on the troubleshooting page, which lists common causes and fixes. If you think the reviewer got it wrong you can appeal from the developer dashboard.

Go through everything on this list before you send it again. Reviews can take longer after a refusal and nobody enjoys going round three times.

## If you'd rather not check by hand

[Check a listing](/app/mine/check) goes through {{draftRules}} of these rules for you. Paste your manifest and it marks the lines to look at with a link to Google's page for each. This happens in your browser and the manifest isn't sent anywhere. You need to log in.

It can't see your code, your screenshots or the dashboard's privacy form. So an extension without a single remark can still be refused, and please don't come shouting at us when it is.
