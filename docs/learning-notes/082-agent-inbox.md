# 082 · How the agent inbox keeps a decision reachable

**Implemented and evaluated** — SQL projections, authorization, context selection and retries.

Suppose an agent asked you to approve a task and then completed 21 more jobs. A query for the last 20 runs drops the approval. In `AgentStore.inbox`, two PostgreSQL `DISTINCT ON` selections answer separate questions. The latest goal provides a preview, while the oldest unresolved decision supplies a link. The history limit affects neither selection. A UUID breaks ties when timestamps match.

Sharing an agent definition grants access to its configuration. Run history belongs to the caller. The new endpoint reads under the existing workspace and actor settings so a delegate sees their own activity. The regression test grants access, checks for an empty delegate history and preview, then withdraws access and expects a 404.

`AgentInbox` keeps one draft per recipient. Quoting a result makes the exact context editable. Sending binds that goal to the selected version and one request ID. If the response is lost after commit, retrying the same command returns the existing run. A browser test drops the first response and compares both submitted commands.

Visible conversations poll after two seconds during active work and fifteen seconds when idle. Each poll includes agent summaries, so large rosters will need measurement before increasing refresh frequency. The list, selected history and review link share the existing run ledger. No additional copy of private conversation history is stored in the browser.
