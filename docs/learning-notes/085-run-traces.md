# 085 · A trace that survives reconnects

**Implemented and locally evaluated** · workflow observability, PostgreSQL row security, server-sent events and deterministic evaluation.

V23 records state transitions in the same transaction as the run. The engine adds codes for operations like reading tasks and requesting synthesis. Payloads remain outside the trace table. `RunTrace.snapshot` checks membership and resolves visible version names for the lead and its reviewers.

A sequence number can be allocated before a concurrent transaction commits. Reading only IDs greater than a cursor can skip that delayed event. The stream sends a replacement snapshot on change. This works for short, bounded runs. For much longer histories we would need a different replay strategy.

`RunTimeline` uses relative timestamps and checks ordering such as approval before dispatch. Server authorization still decides whether dispatch is allowed. The harness checks actor separation and payload omission. Edge checks the timeline against synthetic reviewer events. The installed browser check reopens a local memory trace.
