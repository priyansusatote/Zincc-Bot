# P12 release qualification · 1 December 2026

The authorized batch covers P12.1–P12.5 on the developer workstation and a fresh self-hosted core install. The qualification used synthetic inputs and disposable databases. Public multi-tenant rollout remains gated.

| Gate | Local result | Evidence boundary |
| --- | --- | --- |
| Isolation and reliability | Spring rejects over-quota admissions with 429. Replaying an accepted ID preserves it. PostgreSQL RLS, lost leases, stale feeds, approval replay, provider 429/5xx and worker recovery are covered in the suite. | Model outages use controlled HTTP providers. The load drill has zero model or connector calls. |
| Upgrade and recovery | Migrated a V18 database with two pre-existing runs. One current-day run carried into the V19 quota. A logical restore preserved states and outbox entries. An offboarding that postdated the snapshot was reapplied in quarantine. An actual P11 binary authenticated and read a workspace on V19 before rolling forward. | Local Temporal restarted a worker on persisted workflow history. This drill does not cover restoring a hosted Temporal cluster, keys or off-site backups. |
| Team operations | Operator scripts provision OIDC identities, maintain roles, preserve the last owner, set limits, export audit CSV and expire audit records in batches. Runtime login cannot read admin history. | Scope is workspace administration and agent admissions. No customer billing or company-wide IdP lifecycle automation. |
| Offline installation | Verified archive checksums, image identities, local issuer discovery, actual Edge login, protected workspace reads and loopback ingress. The internal application namespace had no default route and the outbound TCP probe failed. | Windows Desktop running Linux amd64. The base distribution ships without model weights. The separate CPU measurements cover one optional model. |
| Evaluation | 240 P12 contract scenarios across six cohorts. All passed. Maven reported 318 tests, 309 passed and nine opt-in skips. Separate Docker runs passed all five selected knowledge and sandbox tests, including OCR. Python operator suite passed 13 tests. | The 240 scenarios count distinct case inputs within each cohort. They are deterministic behavior checks, not 240 real-world tasks completed by an LLM. |

## Load and restoration

PostgreSQL 18.7, Docker Desktop Linux VM, 16 logical CPUs visible and 7.46 GiB VM ceiling. Ten pgbench clients submitted ten transactions each to one workspace under RLS. Each transaction inserted a queued run and its outbox record, using the application's two-statement ordering. The workload used one agent, short synthetic goals, no occupied sandboxes, no model prompts, and no external billing. Zero of the over-limit attempts succeeded. In this run the database p50 was **23.619 ms** and p95 **93.474 ms**. These timings exclude browser authentication and HTTP.

A separate Edge session made 100 authenticated workspace reads with ten concurrent clients. The base install measured **87.1 ms** p95 after **71.36 seconds** to readiness. With the optional CPU model and final workbench build, the same check measured **31.14 ms** p95 after **57.45 seconds** to readiness. These are separate runs on the workstation. The final run also completed and persisted a signed-in conversation turn on the sole available route, `local-cpu`, and repeated the previous-binary rollback. The proposed hosted admission SLO remains unverified.

The 152,262-byte synthetic archive took **0.437 s** to create. Restoring and reconciling took **1.438 s** on the same host. Run identifiers and states matched, including one ambiguous outcome. Queued records had no live dispatcher during restoration. A single snapshot cannot establish an RPO. Keep hosted RPO ≤15 min and RTO ≤4 h as targets until a separately provisioned environment passes a multi-service disaster drill.

## What the cases cover

| Cohort | Cases | Oracle |
| --- | ---: | --- |
| Public research | 20 | Exact supporting sentence, tie handling, absent evidence and multilingual terms |
| Structured extraction | 36 | Required field type for numeric, Boolean, string, null and composite provider outputs |
| Recovery | 40 | Real persisted stream length and cursor combinations, including stale or impossible cursors |
| Local model operation | 48 | Route eligibility by capability, privacy, offline attestation and preset preference |
| Inbox triage | 48 | Allowed summaries across three providers, four feed states, freshness and ownership |
| PDF analytics | 48 | Parsed table cell formats across four row selections, units, missing cells and source ordinals |

The original 60-case P2 inventory stays frozen. Its prerequisite-only rows do not count toward these results. No leaderboard or comparative product claim follows from these fixtures. Live CPU inference, including failures, is recorded in the [local model report](../research/p12-local-model.md). Past model comparisons remain in the [P7 results](p7-evaluation.md).

## Release decision

The final local bundle's `release.json` SHA-256 is `fa54e788427578f122f09445b7d0e37b77dd95fd3a320dd70a756f580720e640`. Model weights are separately preloaded. All 20 Edge workbench regressions and all four frontend size budgets passed. The existing workbench on port 8080 serves the updated Connections picker.

Use the local developer release and the qualified self-hosted core for controlled evaluation. Outstanding hosted gates include an independent isolated restore, monitored WAL/backup cadence, end-to-end authenticated admission load at production resource limits, key recovery, inference cost reconciliation and real-user task-quality measurement. A signed publisher release also needs a managed signing identity. The local loader uses a separately trusted manifest digest.

[Installation and incident runbook](../modules/p12-operator-guide.md) · [Admission and recovery drill](../../tools/qualify_release_db.py) · [Offline qualification](../../tools/qualify_offline.py)
