# Sharing selected text with the right workspace

**Implemented and experimentally evaluated** temporary browser access, a one-use capability and an explicit transfer between security contexts. The extension popup reads a selection after the user opens it and previews the source hostname and text. The worker puts the bounded selection in extension session storage for up to two minutes. The new tab's URL carries a random ticket. The worker checks the exact local workbench origin, page path, top frame, tab ID and expiry before consuming the ticket. A lock rejects concurrent collectors until the first collection completes.

The workbench asks the user to confirm the current account and workspace. Import creates a draft in a fresh conversation. The raw URL, query string and selection stay out of browser navigation history. Switching workspaces discards the imported draft. The live Chromium test selected synthetic text on one origin, opened the real toolbar popup and checked the exact draft in the signed-in workbench on another origin. An independent worker test covers forged origins, sibling tabs, child frames, duplicate collection and expiry.

**Walkthrough.** [Worker](../../clients/browser/worker.js), [worker regression](../../clients/browser/worker.test.mjs) and [signed-in qualification](../../frontend/tools/qualify-p13.mjs).
