# Architecture decision records

The table tracks adoption by component. Initial research was completed on 14 November 2026. At adoption, record the task, tested versions, acceptance date, and any changed consequences.

| ADR | Decision | Status |
| --- | --- | --- |
| [0001](0001-control-plane.md) | Spring modular monolith and isolated specialists | Control-plane foundation adopted in P1.1, workers pending |
| [0002](0002-durable-execution.md) | Temporal progression plus action ledger and outbox | Adopted in P3 |
| [0003](0003-model-and-framework-portability.md) | Model/framework contracts and measured routing | Gateway adopted in P2.1, routing and frameworks proposed |
| [0004](0004-data-retrieval-and-memory.md) | PostgreSQL-first data and evidence-based analytics | Proposed |
| [0005](0005-execution-isolation.md) | Brokered sandboxes and outbound customer runners | Partially adopted in P6 |
| [0006](0006-client-and-delivery.md) | React workbench, staged capability delivery, later polish | Web shell adopted in P1.4 |
| [0007](0007-code-generated-scenes.md) | Editable scenes with isolated interactive and video runtimes | Proposed |
| [0008](0008-delegated-authority-and-data-sharing.md) | Explicit delegated authority and audience-bound sharing | Proposed |
| [0009](0009-connected-ai-engines.md) | Separate model connections from connected engines and their account lifecycles | Adopted for local P9 contract |
| [0010](0010-workspace-access.md) | Transaction-local workspace membership reads under a restricted PostgreSQL role | Adopted in P1.2 |
| [0011](0011-browser-identity.md) | OIDC browser sessions with live workspace authorization | Adopted in P1.3 |
| [0012](0012-conversation-replay.md) | Atomic turn projection and replay within a private conversation | Adopted in P2.2 |
| [0013](0013-phase-two-boundaries.md) | Inference locality, explicit public research and atomic turn usage | Adopted in P2.3–P2.5 |
| [0014](0014-agent-versions-and-connector.md) | Pin definitions, intersect grants, bind approval to one provider action | Adopted in P3 |
| [0015](0015-private-document-pipeline.md) | Fixed local document worker, private retrieval and deterministic dashboard provenance | Adopted in P4 |
| [0016](0016-private-integrations.md) | Private connector feeds, pinned skill grants and durable read-only triggers | Adopted in P5 |
| [0017](0017-team-runs-and-private-memory.md) | Bounded reviewer teams, versioned private recall and offline promotion | Adopted in P7 |
| [0018](0018-framework-planning-boundary.md) | Isolate framework planning and retain one action owner | Adopted in P9 |
| [0019](0019-chat-source-reads.md) | Authorize an account read before and after a model selects the operation | Adopted in the connected-app chat workbench |
| [0020](0020-creative-artifact-execution.md) | Immutable creative source, scoped publication and media execution | Adopted for local P10 profiles |
| [0021](0021-chat-tool-discovery.md) | Discover member-scoped tools in the general composer and validate the account again at execution | Adopted in the local workbench |
| [0022](0022-workbench-delivery.md) | Serve a responsive same-origin client with on-demand tool loading and build-time byte budgets | Adopted for P11 |
| [0023](0023-release-admission-and-offline-install.md) | Transactional agent quotas and disconnected local distribution | Adopted for P12 |
| [0024](0024-device-clients.md) | Device grants and browser selection handoff | Adopted for P13 |
| [0025](0025-dashboard-questions.md) | Bind dashboard questions to an authorized saved revision and calculate answers through the existing report service | Adopted in the local workbench |
| [0026](0026-workflow-receipts.md) | Keep case review, transactional reservations and provider read-back distinct | Adopted for P15 |
| [0027](0027-model-output-contracts.md) | Decode bounded model proposals before feature-specific validation | Adopted in the local workbench |
| [0028](0028-chat-action-handoff.md) | Read selected accounts together and bind a chat handoff to the selected agent version | Adopted in the local workbench |
| [0029](0029-daily-briefing-schedules.md) | Schedule the reviewed briefing and reuse its private worker and receipt rules | Adopted in the local workbench |
| [0030](0030-github-read-routing.md) | Route clear GitHub reads without inference and keep repository authorization at execution | Adopted in the local workbench |
| [0031](0031-morning-agent.md) | Bind morning reviews to approved sources and a model route | Adopted in the local workbench |
| [0032](0032-agent-continuity.md) | Pin conversation history, bound review teams and replay scoped events | Adopted in the local workbench |
| [0033](0033-lazy-tool-routing.md) | Retrieve a small tool shortlist and bind each dispatch to a reviewed ticket | Adopted in the local workbench |
| [0034](0034-action-plans-and-local-recall.md) | Group reviewed calls, scope MCP registrations and rank private notes offline | Adopted in the local workbench |
| [0035](0035-assistance-and-durable-plans.md) | Route ordinary chat to scoped tools and dispatch approved groups from Temporal | Adopted locally |
| [0036](0036-workbench-feedback.md) | Keep graphics, sound and motion independent of task execution | Adopted locally |

Future ADRs must state context/problem, decision, alternatives, trade-offs, consequences, and verification. A library name alone is not a design decision.
