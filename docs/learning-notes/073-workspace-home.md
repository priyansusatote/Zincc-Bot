# A workspace that opens on the user's work

![Workspace with a saved agent and one pending decision, using synthetic data](../design/workspace-home.png)

**The problem.** The signed-in local instance had eight destinations, six saved chats and five visible sample accounts. It reopened an old thread on arrival. A new user had to discover which tools were ready and why a typed message could not be sent.

**What changed.** A fresh draft shares the home screen with actual agents and review requests. A user can carry a draft into a specific agent or public research, return to chat, search workflows, or resume a case. Drafts stay local until the corresponding submit action. Opening an existing conversation still restores its saved turns. The agent lists and visible review requests in the supplied bot screenshots informed this interaction. Zincc obtains both lists from its own backend.

**Engineering.** `AgentStore.home` queries a small projection inside the caller's authorized database transaction. The browser gets the four alphabetically first accessible agents and three oldest pending decisions. It does not need complete definitions, action digests or receipts to draw the home screen. The agent workspace loads current state again when a link opens. A stale agent version still requires review before a start. Visibility changes refresh the projection, with a 30-second refresh while the home screen is visible. Retrieval failure offers a retry and clears the previous snapshot.

**Limits.** Recent workflow cases and existing conversation history remain available by design. For older records the product has no universal marker distinguishing personal work from a prior test. The sample account controls use the explicit fixture flag. These changes cover entry, navigation and handoff. Individual tools retain their own supported operations and permissions.

**Verification.** Edge passed 33 browser tests. The Spring build passed 334 tests and skipped 13 optional checks. In the packaged app a signed-in user could open a saved agent with the draft intact, review public search terms, find the expense workflow and reveal five previously collapsed sample accounts. The home projection also passed a PostgreSQL test with two members of the same workspace. The second member could see neither the first member’s private agent nor their outstanding decision.
