# Content script probe

A throwaway extension that answers one question before the side panel was built: can an extension's
content script run on the Chrome Web Store? It declares one content script for
`https://chromewebstore.google.com/*` and, as a control, `https://github.com/*`; the script only marks the
page (`data-probe="ran"`) and logs a line.

Run (Chrome for Testing, Playwright installed globally, a display or `xvfb-run`):

    xvfb-run -a node extension/probe/run.mjs

Result on 2026-12-20, Chrome for Testing 158.0.8127.88: the store search page loaded, the script did not
run there (`data-probe = null`, no log line); on github.com it ran. Chrome keeps extensions out of its
own store pages. The Nichedawn extension does not inject anything into any page: it has no content
script and reads only the tab's address.

This folder is not part of the built extension.
