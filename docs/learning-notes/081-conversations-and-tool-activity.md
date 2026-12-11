# 081 · What can the interface prove about a tool call?

**Implemented and evaluated** — request lifecycle, typed rendering, accessible navigation and asynchronous UI verification.

Consider “Show my open issues.” Chat first asks the backend which app may handle the request. Once that request succeeds, it can ask the selected GitHub connection for issues. `DiscoveredApps` records the operations as it dispatches them. `ToolActivity` shows the pending request, response or uncertainty. A separate issue result, approval preview or delivery receipt explains what actually happened. A successful HTTP exchange alone cannot establish that an external write succeeded.

Agent runs have a different lifetime. The reader keeps the selected run ID across polls so newly arriving work doesn't replace the item being inspected. Home and review links resolve their exact IDs. A recorded task-list observation is parsed only when its known shape is a string array. Other observation text stays literal. Model-authored outcomes use the same restricted Markdown renderer as chat.

The Edge test held a GitHub response open, checked the live state, then released it and checked the resulting list. On the installed workbench a real read from the consented test repository exercised the same path. The connector trace covers operations visible to the client. It resets with the interaction, while durable runs can be revisited. Exposing every backend tool invocation would need a persisted event contract.
