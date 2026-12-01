# Admission under contention

**Implemented and experimentally evaluated.** One run ID identifies one accepted action. PostgreSQL fires the V19 quota trigger after a successful insert. A duplicate request that hits the existing unique ID both preserves its receipt and bypasses charging. The same transaction inserts the outbox row. Raising the quota error rolls both changes back. Spring maps that specific SQL state to HTTP 429.

Ten database clients admitted 100 synthetic runs. The next distinct request failed. The normal Java entry point also passed the replay-at-cap and missing-outbox checks. This measures database admission latency. TLS, authentication, model execution and queue delay each need separate observations. [Release evidence](../phases/p12-release.md)
