# 097 · Temporal recovery at an external side effect

**Implemented and locally evaluated** — transactional outbox, replay, row security and idempotent admission.

ToolPlans.submit binds approved tickets and the encrypted payload in one transaction. A queued row doubles as the outbox. ToolQueue retries delivery using a stable workflow ID. Without this bridge, a crash between database commit and workflow start could leave work stranded.

ToolDesk commits submitted before making a call. It commits completed and the encrypted result together afterward. If the worker disappears between these transactions, no local record proves whether the provider acted. Retrying blindly could duplicate a write. Recovery stops for reconciliation. If the checkpoint already committed, the next activity skips it.

The PostgreSQL test recreates the coordinator after one result, rejects a second caller and checks ambiguous delivery. Two real public calls completed after browser closure. The server and Temporal still have to run. This was a local read test, not a hosted disaster recovery exercise.

**Interview question** — Why can't a workflow engine guarantee exactly one external effect? The remote service is outside the local transaction. A provider-supported idempotency key or a queryable external receipt can close that gap for a particular integration.
