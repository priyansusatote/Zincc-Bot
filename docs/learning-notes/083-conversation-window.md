# 083 · What does the next model call remember?

**Implemented and locally evaluated** · context engineering, privacy boundaries and idempotency.

When a user says “use the earlier code,” the worker needs the exact history available at submission. In `AgentStore.startInternal`, a transaction-scoped PostgreSQL advisory lock serializes competing submissions for the same person and agent. An active conversation blocks another turn. Replaying the original UUID returns its existing run. The transaction commits its serialized input and outbox entry together, so delayed execution cannot accidentally read a newer message.

`ThreadContext.pack` measures escaped JSON, keeps recent complete question–answer pairs and restores chronological order. The meter previews this history allocation. Compact reduces the next turn from 6,000 to 1,800 UTF-16 units. A long final pair may require excerpts. This strategy has predictable size but can forget a critical constraint. Starting fresh leaves saved history intact.

`AgentEngine.choose` passes prior exchanges as actual chat roles for native agents without tools. An agent with task grants still has to return a validated action. Test cases exercise escaped text, fresh boundaries, version changes, retries and role preservation.

**Exercise** · Add an oversized answer containing emoji next to the truncation point. Verify that the serialized turn parses and fits the selected limit.
