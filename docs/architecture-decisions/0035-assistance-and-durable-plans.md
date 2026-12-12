# 0035 · Shared tool discovery and durable approvals

Adopted locally on 12 December 2026. Supersedes the browser execution and result lifetime in [0034](0034-action-plans-and-local-recall.md).

## Problem

A text model cannot infer account access. The chat preflight had a small list of known operations and treated everything else as plain text. A browser also cannot be responsible for finishing an approved workflow after it closes.

## Decision

* Use the current message for app discovery. Handle tool inventory, simple city weather and explicit public lookups directly. Let a configured model choose among native reads, ordinary text, deeper reasoning, a ranked action and a review plan. A named registered MCP tool can match locally. For a Composio goal retrieve up to six suggestions and inspect the selected schema. A match grants no authority.
* Start independent planning alongside a public lookup or critique. Keep the selected provider boundary. The optional reasoning route may spend additional quota. Never let returned content initiate calls. Reuse same-route Temporal teams for eligible inbox reviews.
* V27 records the selected assistance mode. V28 projects bounded activity labels onto the conversation turn. An empty text delta wakes replay clients without contaminating the answer or model history. Inbox activity uses run_trace. Progress describes operations and omits prompts, raw results and private reasoning.
* In V26 an approved group atomically claims its tickets and persists encrypted calls and dependent task descriptions. The first ticket identifies the group. A periodic dispatcher submits queued rows to Temporal with deterministic workflow IDs. The workflow gets identifiers only. Each activity reloads the checkpoint, verifies the grant and fingerprint, marks the ticket submitted, calls the provider and commits the receipt and updated encrypted checkpoint together.
* Fail closed on unconfirmed submission. Completed steps are skipped during replay. Paused dependent steps need a new preview. A continuation consumes its parent once and carries prior results forward. A 30-minute age check limits stale execution. Unsubmitted drafts remain local to the browser.

## Alternatives and consequences

Loading all schemas wastes inference context. Trusting a model's own account inventory produces false denials and overclaims. Automatic retries across an unconfirmed external write risk duplicating effects. Storing payloads in Temporal history increases exposure. The selected approach requires PostgreSQL, Temporal, a retained encryption key and manual reconciliation of ambiguous outcomes. Encrypted payloads remain until database maintenance removes them. Application-level expiry and key rotation for retained results still need work. Hosted high availability has not been qualified.

## Evidence

The database test recreates the coordinator between calls and simulates a lost acknowledgement. The installed workbench queued public Composio and Context.dev reads, closed the browser and recovered both receipts in a fresh browser. The agent routing checks include a planner and critic barrier. See [status](../status.md).
