# 084 · From independent reviews to one answer

**Implemented and locally evaluated** · L-MAS-01, bounded parallel execution and fencing.

In `AgentTeams.automatic`, the lead and up to two child runs are admitted in one transaction. SQL ranks eligible same-route agents by terms in their names and instructions. Each gets only the supplied goal plus its own role. A duplicate request finds the existing child assignments. Quota exhaustion rolls back the group.

The lead returns a joining state until every child completes. `AgentEngine.synthesize` sends the reviews as untrusted evidence to the lead outside the transaction, then reacquires the row lock and checks the step number and permissions. A late response cannot overwrite cancellation. The manual team mode still permits a human choice.

The harness test checks two distinct reviewer results, one synthesis and no extra model call after terminal replay. The browser counts reviewer completions preceding synthesis. These tests establish coordination. Comparing final answer quality against a single agent under an equal budget remains a separate experiment.
