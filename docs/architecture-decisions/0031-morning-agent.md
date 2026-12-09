# 0031 · Review selected sources with a scheduled model

Adopted for the local workbench on 9 December 2026.

## Problem

A daily review outlives the chat that created it. Accounts can disappear, a model alias can change and a worker can crash while waiting for inference. A saved prompt alone cannot establish continuing authority.

## Decision

Use the private daily routine and run tables. Keep normal briefings independent of inference. A morning review additionally records the selected route, its configured provider and model, and an optional opaque GitHub target. Validate freshness, skill version, ownership and grants at execution. Changing the Gmail-only reader requires confirmation of the prior digest and the new reader in the schedule transaction. Changing versions pauses older routines.

Claim queued work for four minutes with a new UUID. Release the transaction before fetching GitHub issues or calling a model. Validate the lease, current scope and route again before publishing under the matching claim. Limit model inputs to indexed summaries. Resolve returned indices to trusted source fields. The model cannot specify links, recipients or actions.

## Alternatives and consequences

A second scheduler would duplicate trigger, access and recovery logic. Holding database locks across model calls would delay revocation. Expiring claims allow recovery after a crash but a provider request can repeat. Fencing protects the saved result, without promising exactly-once inference. Revocation cannot recall information already sent to an approved provider. The free router pins a service alias, so its downstream model may vary.

Manual delivery preserves existing read scopes. Sending from Zincc needs a separate provider write grant, exact destination and content approval, dispatch deduplication and a provider receipt.

## Verification

IntegrationStoreTest exercises a denied upgrade, explicit replacement, job replay, cross-owner isolation and GitHub withdrawal using PostgreSQL and test adapters. MorningAgentTest rejects invented indices and action fields. The browser journey covers source selection, draft editing, consent, scheduling and manual run progress.
