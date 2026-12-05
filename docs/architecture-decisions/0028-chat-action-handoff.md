# 0028 · Multi-source briefings and chat delegation

Adopted 5 December 2026.

Discovery could identify several providers while the workbench could act on only one. Moving from chat to an agent also lost the proposed goal. Both journeys need a visible choice about the account or agent that gets the work.

**Decision.** The browser submits one to six distinct feed IDs for a briefing. Spring takes shared feed locks in UUID order inside the caller's workspace and principal scope. It checks every grant and the ten-minute freshness window before reading up to three items per account. The response preserves selection order. A single unauthorized or stale feed rejects the request. Rechecking uses the same read rules as the single-account tool.

Chat delegation passes an editable goal in workspace-local UI state. Starting a run submits the selected agent version and an idempotency key. Under the definition lock, a fresh request checks the current version and inserts its outbox entry in the same transaction. A retry checks the version stored with the original run. Team runs apply the displayed version check to the lead. Each reviewer is pinned at admission. Existing clients can omit the optional version.

**Alternatives and consequences.** Parallel calls from the browser could display partial results after one account fails. Sending account contents to a model would add an inference dependency to a deterministic read. A separate agent dispatcher would duplicate grant and approval checks. The chosen design bounds database work and allows a disconnected briefing from fresh local content. A stale source can delay the whole selection. The user can remove it or sync it and retry.
