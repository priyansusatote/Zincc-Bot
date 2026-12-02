# Installed workbench and desktop companion

**Implemented** the web manifest, a navigation-only service worker, local speech controls and a Java desktop companion. **Experimentally evaluated** offline launch and recovery with Edge. The browser tests exercise draft dictation using a synthetic recognizer. The notification test reads the actual service-worker notification and checks that an approval title stays private. Device microphone quality and on-device voice availability require hardware trials.

A service worker can intercept requests for pages it controls. Persisting every successful response would make a shared computer retain private conversations after logout. Here the worker fetches the current workbench. If navigation fails it returns a small public recovery page. The network is authoritative again on reconnect. The offline test checks for an empty CacheStorage and for absence of the account label.

Speech input adds words to the composer after checking for an already-installed local language. Read-aloud selects a voice marked as local by the browser. Sending still uses the existing model choice and explicit submit control. The desktop companion sends a short-lived pairing code to the runner through standard input. Closing or disconnecting stops its foreground lease.

**Walkthrough.** See [device controls](../../frontend/src/DeviceClient.tsx), [navigation fallback](../../frontend/public/device-worker.js) and [desktop companion](../../clients/desktop/ZinccDesktop.java).
