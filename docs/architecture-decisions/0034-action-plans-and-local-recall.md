# 0034 · Reviewed action groups and offline memory retrieval

Adopted in the local workbench · 12 December 2026

## Context

A single approved tool cannot express a cross-app outcome. A plan can create new risks when its later arguments depend on an earlier, untrusted result. Separately, notes stored using the user's own words can be hard to recall with different phrasing.

## Decision

A selected route can propose one to four tasks with a source and a dependency boundary. The server rejects unsupported sources, repeated tasks, malformed dependencies and excessive plans. The model has no dispatch capability. A manual plan uses the same controls. The browser prepares active tasks, requests a separate preview for each one and shows the exact normalized arguments together. After explicit approval it submits each reviewed call in order. SQL ticket claims, caller isolation, provider restrictions and per-call rechecks from [0033](0033-lazy-tool-routing.md) remain authoritative.

A dependency starts another review group. A user can select and edit an excerpt for drafting the next Composio call. The discovery query omits that excerpt. A combined explanation consumes the final completed ticket's one explanation allowance. No plan or raw results are saved in browser storage. Closing the dialog loses the plan and prevents later submissions. A request already in flight may complete. On an uncertain response stop the remaining calls and inspect the destination and activity before replanning.

Custom MCP tools are operator-registered for a single workspace with an explicit name allowlist, a separate optional bearer secret per registration and a fixed origin. HTTPS is required except for literal IPv4 loopback. In local-only mode only that loopback destination can be used. Untrusted pages and model outputs cannot add a server. Every workspace member can use that workspace's approved service tools. A deployment requiring per-user OAuth must keep those service credentials out of this registry.

Rank private memory using one offline MiniLM batch for the query and at most 64 notes. Validate all returned vectors. Combine cosine similarity with a saturating term score. Recheck note revisions and membership before returning matches. The third optional automatic team reviewer focuses on measurable checks. The same-route and ownership constraints remain.

## Alternatives and consequences

A durable workflow for arbitrary external calls would require encrypted argument storage, resumable consent, expiry, cancellation and provider-specific reconciliation. The browser coordinator preserves the existing transient data boundary. It cannot keep running on a closed laptop. Partial success does not imply rollback. A general MCP URL input would allow untrusted network destinations. A separate approximate search service would add index synchronization and deletion paths for a small private corpus. The existing worker has a cold-start cost. See [the Typesense evaluation](../research/typesense.md).

## Verification

The browser suite checks a reviewed pair followed by a dependent draft, a redacted handoff and a failed first call. A local HTTP MCP fixture verifies pagination, token separation, session IDs and filtering. Embedded PostgreSQL tests check private memory and a three-reviewer join. The installed workbench completed a two-provider public plan and an offline retrieval comparison.
