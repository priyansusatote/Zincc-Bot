# 080 · Following a run from the workspace

**Implemented and evaluated** — bounded PostgreSQL reads, workspace authorization and responsive layout.

The home page answers two different questions. “What is my agent doing?” uses the three most recently created queued, running or approved runs. “What needs my attention?” uses runs waiting for review or requiring a delivery check. Both use the caller’s existing authorization scope. The browser receives a short label, state and run ID. Opening a row loads the authorized detail view.

The detail query normally includes the latest 50 runs. A long-running job can age past that limit while its link still appears on home. Including the same active selection in the detail query keeps an older job reachable. A job may still finish between requests. The detail view reads the current state.

The home page polls every 30 seconds while visible, refreshes when the tab becomes visible and cancels its request on unmount. Its layout follows the available column width, so opening the sidebar can rearrange composer controls even with a fixed browser width.

The Java suite exercised visibility for the owner and another user, then moved a queued run into review. Edge tests opened a specific run, collapsed the sidebar and checked the send controls at narrow widths. Polling adds a freshness delay, and the home summary covers only three active jobs.
