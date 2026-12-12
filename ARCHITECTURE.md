# Zincc architecture

Chat derives the optional `streamingRoutes` directory field from the gateway's filtered route capabilities. The browser follows finite, revisioned event batches and keeps unsent text separate from the pending command. Rendering can pace an appended passage but never changes the persisted snapshot or command. [Chat presentation and replay](docs/learning-notes/100-streaming-chat.md)

[ADR 0036](docs/architecture-decisions/0036-workbench-feedback.md) separates browser-only graphics, motion and opt-in audio from task state. Chat indexes questions already present in the active snapshot. No additional provider requests, database writes or permissions are needed for navigation.

[ADR 0035](docs/architecture-decisions/0035-assistance-and-durable-plans.md) supersedes the transient plan lifecycle. V26 stores encrypted, principal-scoped checkpoints. The queued row is the Temporal outbox. Workers recheck the preview fingerprint, grant and membership at dispatch and commit the receipt with progress. V27 records the chat assistance mode in snapshot and replay. Automatic routing selects bounded capabilities while the model stays outside the execution boundary. For Chat weather follow-ups, discovery accepts a prior tool hint without receiving the earlier answer. ConversationApi independently derives the previous mode from the history returned by the revision-checked reservation. Only the immediately preceding completed weather turn enables a location fragment. [Follow-up routing](docs/learning-notes/098-weather-follow-ups.md)

[ADR 0034](docs/architecture-decisions/0034-action-plans-and-local-recall.md) covers the browser's reviewed groups of up to four calls, workspace MCP registrations and hybrid memory retrieval. Each call reuses the V24 ticket boundary. An unsubmitted draft is transient. Long-running Temporal team runs retain their own lifecycle. AgentEngine can assign proposal, challenge and validation work across three reviewers. Private note retrieval reuses the pinned, offline knowledge image and rechecks the note snapshot after inference.

[ADR 0033](docs/architecture-decisions/0033-lazy-tool-routing.md) covers Tool library discovery, isolated Composio links, Context.dev MCP and V24 single-use dispatch tickets. ToolDesk handles these explicit operations outside the conversation ledger. Single-call provider output is transient. Approved plan results are saved encrypted. V25 records a single explanation claim per completed ticket. Only an explicitly reviewed excerpt may be sent from the result viewer for a tool-free explanation. AgentMemory ranks source-linked notes locally. Automatic review assigns complementary perspectives to two reviewers when available. AgentEngine checks the evidence in optional answer evaluations. None of these signals can grant execution rights.

[ADR 0032](docs/architecture-decisions/0032-agent-continuity.md) describes how the inbox pins conversation context at admission, keeps reviewer assignments tool-free, and streams committed activity. V23 adds bounded history to each run and a row-secured event table. App discovery runs on the current message independently of prior turn context.

The agent inbox reads the existing run ledger through a caller-scoped projection. PostgreSQL computes the latest task preview and oldest pending decision per visible agent independently. A second query reads up to 20 runs for the selected agent and rechecks its visibility. The roster and task list can briefly differ if a run changes between reads. Submission reuses version checks, quota enforcement and the transactional outbox. An explicit quote becomes editable text in a workspace-local draft. [Inbox lifecycle](docs/learning-notes/082-agent-inbox.md)

Chat presents three kinds of evidence. Turn snapshots and replay supply model text and terminal state. The current app interaction records the requests the client actually issued and displays each connector’s returned result. The agent reader uses durable run IDs, outcomes, observations and receipts from the authorized agent view. A client request acknowledgement and a provider delivery receipt have different meanings in the UI. [Execution and verification](docs/learning-notes/081-conversations-and-tool-activity.md)

The chat shortcut and conversational morning requests share the same scoped discovery endpoint. Opening setup lists targets. Previewing is a separate request with explicit source IDs and a review model. The client keeps chat and review drafts in memory and invalidates the preview when its inputs change. [UI lifecycle](docs/learning-notes/079-morning-workspace.md)

The morning agent is a specialized daily briefing. The server resolves sources under the caller’s grants and binds the selected model route to the schedule. A worker claims the run before remote calls, then rechecks its claim and permissions before publishing source-linked suggestions. The model has no delivery tools. [Decision and failure modes](docs/architecture-decisions/0031-morning-agent.md)

Chat discovery and the GitHub planner share a read-only intent recognizer. The current caller’s catalog resolves a prior target, and GitHub rechecks the member grant at execution. Other requests use model interpretation. The browser renders model text through an on-demand Markdown lexer and a fixed set of React elements. [Execution path and trade-offs](docs/learning-notes/075-github-reads-and-replies.md)

Daily briefing scheduling promotes a reviewed set of feed IDs to an existing pinned routine. Admission checks scope, freshness and reader permissions in the same PostgreSQL transaction as installation and schedule creation. Latest-result reads use the existing receipt withdrawal rules. [Decision](docs/architecture-decisions/0029-daily-briefing-schedules.md)

The workspace home reads up to four saved agents, three outstanding decisions and three active runs under the same PostgreSQL membership and row-security rules as the agent workspace. The detail query includes the active selection even when newer terminal runs fill the recent history window. Opening a row rechecks access. [Query and UI lifecycle](docs/learning-notes/080-workspace-activity.md)

Source briefings validate up to six selected feeds inside one caller-scoped PostgreSQL transaction. Chat delegation carries a draft into the existing agent harness. Run admission checks the selected agent version and commits the run and its outbox entry together. [Decision and concurrency semantics](docs/architecture-decisions/0028-chat-action-handoff.md)

The mounted workspace holds the initial model choice for new drafts. A reopened thread reads its own route from the last turn of the opening snapshot. An explicit change applies to that thread, and a retry retains its original command. Switching workspaces resets the local selections. The connector view reuses one authorized snapshot across Apps, Routines and Receipts. [Chat model selection](docs/learning-notes/076-chat-route-continuity.md) · [Workbench state and interaction](docs/learning-notes/071-workbench-redesign.md)

The model gateway decodes a proposal once and passes a JSON tree to its consumer. Workflow extraction, GitHub intent and Studio share the object reader and retain their own field and action checks. Native and framework agent steps pass through the same reader before dispatch decisions. [Output contracts and recovery](docs/modules/model-gateway.md#model-output-contracts)

Dashboard chat binds a question to a saved private report revision in the current tab. The selected model classifies the question. Spring authorizes the report, calculates its figures and returns a source page. [Dashboard question decision](docs/architecture-decisions/0025-dashboard-questions.md)

P15 keeps private case state and shared reservation capacity in PostgreSQL. External dispatch commits a destination-bound claim before making a provider request. The workbench distinguishes local, operator-supplied and independently verified receipts. [Workflow receipt decision](docs/architecture-decisions/0026-workflow-receipts.md)

P13 keeps browser sign-in in the workbench and native actions behind separate paired device grants. A selection ticket binds reviewed browser text to one workbench tab. [Device trust boundaries](docs/architecture-decisions/0024-device-clients.md)

P12 commits workspace agent-run usage and outbox admission in one database transaction. Operators use a separate role for SSO provisioning, quotas, audit export and audit retention. The offline API, DB, identity service and optional CPU model share an internal network with a loopback ingress. [Release architecture](docs/architecture-decisions/0023-release-admission-and-offline-install.md)

P11 packages the responsive web client with Spring. The app loads specialist views on demand and enforces compressed startup and total script budgets from Vite’s build graph. The authorization and receipt model remains server-owned. [Device packaging decision](docs/architecture-decisions/0022-workbench-delivery.md)

Ordinary chat discovers four app families from the signed-in member's scoped catalog. Only capability descriptions and the current question enter discovery inference. The account choice and effect-specific authorization remain in the existing connector endpoints. [Design and trade-offs](docs/architecture-decisions/0021-chat-tool-discovery.md)

Creative Studio stores private source revisions in PostgreSQL. The media queue uses the existing Temporal service. Saved scene data selects from installed renderers. Workspace publication binds an approved source revision and supports withdrawal. [Execution and trust decision](docs/architecture-decisions/0020-creative-artifact-execution.md)

The GitHub pilot uses member-scoped Composio sessions, a server-configured repository and a durable issue proposal. The selected model interprets free-form issue requests. Spring validates its structured decision, binds the account and repository, and handles retries of the same draft request. Spring claims each approved proposal before provider dispatch and retains the returned issue URL. A submitted claim survives a lost reply. [GitHub action boundary](docs/learning-notes/049-github-approval.md)

Chat can read one explicitly selected connector feed. Two short PostgreSQL transactions check its visibility and freshness on either side of model inference. A fixed dispatcher interprets the permitted action, retrieves the items and returns them directly to the browser. The model and the conversation store receive no retrieved items. [Action boundary and trade-offs](docs/architecture-decisions/0019-chat-source-reads.md)

The web client scopes navigation to the authorized workspace. Switching tools preserves the current thread and its replay cursor. Each selected tool owns its polling lifecycle. [Workbench state and verification](docs/learning-notes/047-workbench-navigation.md)

The engine workbench sends the displayed model, connection and grant generation as a start precondition. Spring verifies that tuple while freezing the run receipt. The attention inbox reads the existing member-scoped run and action records, including outstanding decisions older than the recent history window. Device recovery advice comes from bounded receipt codes and runner presence. [Execution and verification](docs/learning-notes/046-workbench-decisions.md)

P9 framework workers run one SDK planning turn inside the existing Docker broker. Spring supplies inference and owns tool dispatch. The agent revision pins its framework. Private engine selections and generation-bound run receipts use PostgreSQL row security. A paired runner sees the selected model before it can claim a task. The claim is single-use, and a late completion must still match the run, device and active grant. [P9 boundary](docs/architecture-decisions/0018-framework-planning-boundary.md) · [Provider qualification](docs/modules/phase-nine-builder.md)

P7 uses the existing agent outbox and Temporal worker for bounded team runs. The owner resolves differing reviews. PostgreSQL protects source-linked notes and versions their local recall cache. Offline harness promotion is separate from production dispatch. [P7 architecture decision](docs/architecture-decisions/0017-team-runs-and-private-memory.md).

P6 routes knowledge and curated MCP subprocesses through a shared Docker broker. Customer devices use a separate outbound polling protocol with owner-scoped job leases. Each browser review launches a fresh offline session and exports a bounded receipt. One Docker Cloud Micro resource passed the lifecycle and declared-domain denial checks. Public executable workloads require additional tenant isolation qualification. [P6 architecture and operation](docs/modules/phase-six-runners.md).

The user approved the architecture plan on 18 November 2026. P1.1 implements the Java control-plane entry point in `io.zincc`. Future feature packages sit directly below that root. Build checks reject package cycles and dependencies on the launcher. The service binds to IPv4 loopback by default and exposes aggregate Actuator health. The sections below describe the full target architecture. See the [running component](docs/learning-notes/006-spring-foundation.md), [technology baseline](docs/technology-baseline.md), and [decision records](docs/architecture-decisions/README.md).

The [engineering learning roadmap](docs/learning-roadmap.md), added 15 November, explicitly maps high/low-level system design and AI/inference topics to component evidence and labs. System-design learning applies throughout this architecture, including capacity, consistency, failure domains and operational trade-offs.

## 1. Boundaries

Optional Numes and TokenRouter profiles contribute routes to the Spring gateway. Local-only admission applies to all route collections before client construction. Offline experiments identify a route by its serving provider and model. [Gateway configuration](docs/modules/model-gateway.md)

P5 adds `io.zincc.integrations` for resource-scoped account sync, versioned skill grants, an MCP stdio client and private read-only routines. Connection checkpoints and scheduled causes are durable PostgreSQL records. Reports reuse the P4 calculation path. [Decision and limits](docs/architecture-decisions/0016-private-integrations.md)

P4 adds `io.zincc.knowledge` for private document ingest, hybrid search and deterministic reports. Spring owns authorization, stored source bytes and versioned projections. A fixed local container owns PDF parsing, OCR, embedding inference and decimal analytics. The separate worker receives bounded stdin and returns bounded JSON without credentials, host mounts or network access. Source deletion cascades to derived results. [Decision and consequences](docs/architecture-decisions/0015-private-document-pipeline.md)

P3 adds `io.zincc.agents` to the Spring control plane. An outbox commits with each accepted run. Temporal drives bounded activities and approval waits. Provider writes pass through a PostgreSQL ledger, and their receipts identify tasks in the external provider or explicit sandbox. The initial local worker shares the service process and uses its own task queue. Restart recovery preserves the user's run and private grants. [Architecture decision](docs/architecture-decisions/0002-durable-execution.md) · [Component guide](docs/modules/phase-three-agents.md)

P2.3–P2.5 filter inference routes before client creation, expose public research through a workspace-authorized endpoint and write provider usage alongside terminal turns. The gateway and web-search adapter both enforce the deployment's local-only setting. [Decision and trade-offs](docs/architecture-decisions/0013-phase-two-boundaries.md)

P2.2 stores each personal conversation in the member’s workspace. PostgreSQL allocates replay sequence numbers under a per-conversation lock. The browser can reconnect independently of generation. [Conversation decision](docs/architecture-decisions/0012-conversation-replay.md)

OpenRouter uses the OpenAI chat-completions wire protocol with a distinct provider ID, fixed HTTPS origin and separate credential. The opt-in free profile registers two explicitly selectable text routes. [Model gateway](docs/modules/model-gateway.md)

P2.1 introduces the internal `io.zincc.model` boundary. Callers choose an explicit route. The gateway validates request capabilities, translates provider responses into text or stream events, and records reported usage. Configuration keeps provider clients behind this boundary. Conversation persistence and automatic route selection have separate tasks. [Gateway contract](docs/modules/model-gateway.md)

P1.4 adds a same-origin React client. The optional Maven workbench profile packages built assets into the Spring JAR. A restricted directory function lists only the signed-in identity's memberships. Opening a selected workspace uses the independent P1.2 authorization check. [Workbench contract and deployment](docs/modules/workbench.md)

P1.3 adds an OIDC browser session boundary. The `identity` package resolves a validated issuer and subject to an internal principal, then calls the `workspace` package to check membership for each workspace read. [Identity decision](docs/architecture-decisions/0011-browser-identity.md)

P1.2 implements the first feature package, `io.zincc.workspace`. Its membership lookup uses transaction-local identity and workspace context, separate schema-owner and runtime roles, and PostgreSQL row-level policies. The `postgres` profile enables it. [Workspace access decision](docs/architecture-decisions/0010-workspace-access.md)

**Additive proposal, 16 November:** [connected AI engines](docs/modules/connected-ai-engines.md) distinguishes model connections (including eligible direct plan use) from external agent runtimes (Codex app-server, Claude Code, Grok Build/ACP). A qualified local/isolated worker hosts the external engine; Spring/Temporal still own identity, outer execution and governed actions. This does not replace the native harness or framework adapters. See proposed ADR 0009.

Start with a **Spring Boot modular monolith for the trusted control plane**, separate durable workers, and disposable execution sandboxes. A module boundary is a code ownership and data access rule; it need not be a network hop. Split a module into a service only when isolation, resource use, deployment cadence, or measured scale requires it.

```mermaid
flowchart TD
    UI[Web workbench and later desktop/mobile] --> API[Spring Boot API and event stream]
    LIVE[Voice client] --> MEDIA[WebRTC media service]
    MEDIA --> API
    API --> AUTH[Identity, policy and budgets]
    API --> PG[(PostgreSQL and pgvector)]
    API --> OBJ[(Artifact and document storage)]
    PG --> OUT[Transactional outbox dispatcher]
    OUT --> TEMP[Temporal workflows]
    TEMP --> RUN[Java harness workers]
    TEMP --> PY[Python specialist and framework workers]
    RUN --> MODEL[Model gateway]
    PY --> MODEL
    RUN --> TOOL[Governed tool gateway]
    PY --> TOOL
    TOOL --> EXT[OAuth APIs and remote MCP servers]
    TOOL --> BOX[Sandbox and browser broker]
    BOX --> CLOUD[Hosted isolated environments]
    BOX --> LOCAL[Enrolled customer runner]
    BOX --> RENDER[Isolated scene and GPU render workers]
    MODEL --> PROVIDERS[Cloud providers or local endpoints]
```

The diagram shows logical relationships, not a promise that all services launch in the first task. Voice, remote runners, framework adapters, and distributed caches enter later.

## 2. Control-plane modules

| Module | Owns | Must not own |
| --- | --- | --- |
| Identity and tenancy | Users, organizations, workspaces, membership, service identities | Provider credentials in ordinary account rows |
| Projects and conversations | Project scope, messages, attachments, conversation versions | Workflow retry logic |
| Agents and skills | Immutable published definitions, drafts, manifests, tool grants | Direct execution of uploaded code |
| Runs and automations | Run requests, trigger configuration, UI projections, cancellation requests | Raw media or enormous workflow payloads |
| Policy and actions | Authorization decisions, approvals, idempotency records, receipts | Trusting model text as authorization |
| Connections | OAuth lifecycle, secret references, sync cursors, webhook verification | Returning refresh tokens to an LLM |
| Knowledge and artifacts | Documents, provenance, datasets, citations, artifact versions | Treating vector similarity as truth |
| Models and usage | Capability catalogue, route policies, usage, budget reservations | Hardcoded flagship model dependency |
| Execution | Environment leases, runner enrolment, job placement, resource limits | Tenant code inside the API process |
| Operations | Audit, telemetry, admin diagnostics, retention jobs | Full private prompts in default logs |

Use package-by-domain, explicit public application interfaces, dependency injection, and tests that forbid prohibited module dependencies. Use transactional application services; avoid both controller-to-repository business logic and a generic abstraction for every class. Keep domain behavior independent of provider DTOs.

Suggested future layout (not existing code):

```text
apps/web/
services/control-plane/
services/workflow-worker/
workers/python/
workers/browser/
packages/contracts/
infra/local/
infra/deploy/
evals/
docs/
```

## 3. State ownership and data model

**PostgreSQL** owns product records, policy, action receipts, usage, and materialized run views. **Temporal history** owns durable workflow progression. **Object storage** owns large immutable payloads. Each record includes an owner, workspace, lifecycle state, and revision where relevant. Avoid storing the same mutable state independently in two authoritative systems.

Initial entity groups:

- Organization → workspace → membership/project, with personal workspaces using the same isolation model.
- Agent → agent_version → skill/tool grants; automation → trigger → trigger_delivery.
- Conversation → message; run → step → event; parent_run links bounded child runs.
- Connection → credential_reference → resource_grant; tool_definition → tool_version.
- Action_intent → approval → action_attempt → receipt; idempotency keys scoped to actor and operation.
- Document → document_version → page/block/table/chunk → index_generation; citation points to immutable evidence.
- Dataset → dataset_version → transformation → dashboard/artifact_version.
- Memory_item → evidence_reference → correction/deletion record.
- Budget → reservation → usage_entry; outbox_event; audit_entry; runner → environment_lease.

Use foreign keys that preserve tenant scope, unique constraints for deduplication, optimistic revisions for edits, UTC timestamps plus explicit user scheduling time zones, and decimal types for money. Store provider-reported usage separately from estimates and adjustments.

Tenant isolation: authorization in application services plus PostgreSQL row-level policies for sensitive tenant tables. A transaction-scoped tenant context must not leak through connection pooling. Runtime database roles must not bypass policies; migrations use a different role. Test cross-tenant joins, guessed IDs, search results, exports, background jobs, and signed download URLs.

Tenant isolation is not enough for people sharing one workspace. Runs additionally carry initiator, effective principal, delegation chain and output audience. A shared agent does not inherit its owner's private connections for every caller. Derived artifacts retain source restrictions unless an explicit release authorizes a new audience. [ADR 0008](docs/architecture-decisions/0008-delegated-authority-and-data-sharing.md) defines this boundary.

## 4. A request from acceptance to completion

1. Client sends a request with an idempotency key and intended project/agent revision.
2. Spring validates identity, permissions, input shape, capability availability, and budget. It commits a run request and outbox event in one database transaction.
3. Dispatcher starts a Temporal workflow using a stable workflow ID. Repeated deliveries converge on the same logical run. A reconciliation job repairs stuck dispatch records.
4. Workflow schedules an activity that assembles a versioned context and invokes the chosen harness. Model calls, network I/O, and database changes happen in activities, never deterministic workflow code.
5. The harness returns a proposed tool action or a candidate answer. The tool gateway validates the structured intent and current policy.
6. If approval is required, execution waits durably. Approval identifies the exact action payload and expires. Changed payloads require a new decision.
7. Gateway records dispatch and obtains an external receipt. Verification checks the actual result, not the model's claim of success.
8. Completion produces an artifact or answer with evidence. Usage settles; projections update; the client receives sequenced events and can reconnect from its cursor.

An HTTP acknowledgement means “accepted,” not “finished.” Model stream termination is not task completion. A browser click is not a verified external write.

## 5. Durable execution and action semantics

Use Temporal once real background work is introduced. It supplies durable waits and retry scheduling; operational cost includes another service, persistence, workflow versioning, and history management. Without it, Zincc would have to build these mechanisms around a database queue. [Temporal workflow documentation](https://docs.temporal.io/workflows) informs this choice.

Workflow code must be replay-safe. Persist large transcripts and tool results in object storage and pass references. Use activity deadlines, cancellation, heartbeats for long operations, bounded histories, workflow versioning, and continuation for long-lived automations. Separate workflow workers from request-serving replicas.

External effects cannot generally be made exactly once by a workflow engine. The action ledger records prepared, awaiting approval, dispatched, succeeded, failed, or **outcome unknown**. Use provider idempotency keys when supported. Otherwise reconcile against provider state before any retry. A timed-out email send must not silently send a second email.

Database state changes and an external API cannot share an ordinary ACID transaction. Use outbox delivery, explicit state transitions, and compensating operations where meaningful. Compensation is a new audited action, not a magical rollback of an email already read.

Concurrent work uses bounded fan-out, independent evidence outputs, and explicit merge ownership. Serialize actions that modify the same resource; use leases with fencing tokens where a worker can outlive its lease. A stale worker must fail its final write even if it still believes it owns the task.

Lease generations must never reset on release/recreation; preserve a tombstone or combine a new environment incarnation with its monotonically increasing fence. Fence checks occur at the actual executor/commit boundary. For third-party APIs without fencing, use single dispatch ownership and receipt reconciliation; a database lease cannot revoke an HTTP request already in flight.

## 6. API and event contracts

Use versioned REST/OpenAPI contracts for product APIs; SSE for durable task updates; WebSocket where bidirectional live control needs it; WebRTC for voice media. Generate typed clients from the contract and validate boundary payloads.

Proposed operations: create run, read run, cancel run, respond to approval, create agent version, enrol runner, test connection, create upload, retrieve citations, and read usage. Resource names and exact routes will be specified in the component task, not guessed by UI code.

Run events carry event_id, run_id, monotonically increasing sequence, timestamp, schema_version, type, and sanitized payload. Reconnect may repeat events; clients deduplicate. Sensitive tool output and provider reasoning are not blindly exposed as progress events. Show decisions, evidence, and concise explanations instead of storing private chain-of-thought.

Worker contracts include StartRun, ResumeRun, CancelRun, EmitEvent, ProposeToolCall, StoreArtifact, and Checkpoint. They carry tenant identity, trace context, deadlines, capabilities, policy revision, and immutable agent version. Workers authenticate as scoped service principals.

The [AG-UI mapping](docs/modules/agent-ui-contract.md) is a compatibility boundary, not a second source of truth. Keep presentation patches separate from authoritative records, sanitize raw/provider fields, and recover expired event cursors using a scoped snapshot. Browser closure/disconnection does not cancel a durable run; cancellation is an explicit authenticated command. Mid-run steering creates a versioned instruction event applied at a safe checkpoint; changed action payloads invalidate prior approval.

## 7. Storage, caching, and search

- PostgreSQL first for transactions, metadata, full-text retrieval, and pgvector. Full-text ranking is not automatically BM25.
- S3-compatible storage for source documents, media, checkpoints, and artifacts. Select an actual managed or self-hosted implementation after deployment constraints and licensing are known; a filesystem adapter is sufficient for early local development.
- In-process bounded caches initially. Add Valkey for shared short-lived cache/rate-limit state when multiple replicas require it. It is not the source of truth for money, policy, or action completion.
- Isolated DuckDB/Arrow workers for analytical transformations when introduced. Never run model-generated SQL against the product database.
- No initial Kafka, graph database, dedicated vector database, or search cluster. Introduce one only with evidence the current design cannot meet requirements.

Detailed cache invalidation and context ownership are in [runtime design](docs/modules/agent-runtime.md). Document indexing and extraction are in [knowledge design](docs/modules/knowledge-and-analytics.md).

Scene Studio adds immutable source/asset manifests, review evidence and render-job outputs to the existing artifact domain. It uses a separate media queue and qualified browser/GPU workers through the execution broker. Interactive previews and frame-addressed exports have distinct runtime contracts; generated scripts never run in the Spring process or trusted workbench origin. [Scene design](docs/modules/scene-studio.md) and [ADR 0007](docs/architecture-decisions/0007-code-generated-scenes.md) specify timing, sandbox, cache and recovery boundaries.

## 8. Deployment and scale

Development: local API, PostgreSQL, object-store adapter, and workers added per phase; Docker Compose when available. Temporal becomes a local dependency with durable runs. Do not require Kubernetes to understand or run the early product.

Hosted alpha: API/worker containers, managed PostgreSQL/object storage, isolated execution hosts, managed or self-hosted Temporal. Use separate queues for interactive, ingestion, media, and scheduled work so a long video does not block an inbox answer. Enforce tenant fairness, admission limits, backpressure, and global provider quotas.

Private deployment: same contracts with customer-managed identity, storage, model endpoints, and runners. Fully offline mode must eliminate cloud fallbacks and external telemetry; connectors requiring the internet remain unavailable. Windows Docker/WSL is not automatically an offline native desktop agent.

Scale independently by queue lag, CPU/GPU pressure, provider limits, and tenant quotas. PostgreSQL connection pooling, slow-query inspection, bounded indexes, and archival come before speculative sharding. Separate tenancy into dedicated infrastructure when contractual isolation or workload justifies it.

The [deployment and operations contract](docs/modules/deployment-and-operations.md) defines four profiles, capacity assumptions, admission/fairness, failure responses and proposed service objectives. It supersedes interpreting “100 active runs” as 100 simultaneous compute sessions. Persistent local automation has a real service footprint; minimum hardware remains to be measured.

## 9. Operations, quality, and recovery

Use structured logs, trace IDs, OpenTelemetry spans, and metrics for task success, queue age, tool error rate, model latency, token/cost usage, approval delay, citation validity, and sandbox health. Redact secrets and default to metadata-only observability. User-visible audit records are distinct from short-lived debug logs.

Each component gets relevant tests: domain tests, database integration tests, provider contract fixtures, replay/recovery tests, adversarial permission cases, and end-to-end user journeys. Evaluation datasets are versioned separately from prompts. A model judge is supplementary; deterministic checks and human review anchor the difficult cases.

Release controls: locked dependencies and image digests, vulnerability and secret scanning, SBOM, migrations using expand/contract changes, staged rollout, rollback rehearsal, and backward-compatible worker contracts. Avoid deploying workflow-breaking code without a version migration strategy.

Backups must include PostgreSQL, object versions, encryption-key recovery, and the workflow service's persistence. Proposed initial production objectives: RPO at most 15 minutes and RTO at most four hours, subject to budget and an actual restore drill. These are design targets, not achieved guarantees. Deletion and retention must cover derived indexes, memories, cached results, exports, and backups according to documented policy.

Workflow histories and failure payloads also need privacy/retention controls; use opaque content references and qualified payload encryption. Restore into quarantine with external dispatch disabled, reconcile effects and deletion/revocation records, then resume. Restoring an old state must not resurrect a deleted document or repeat a completed external action. Details and adoption evidence are in the operations contract.

## 10. Architecture acceptance gates

Before public multi-tenant use: prove tenant isolation; revoke credentials during an active run; kill/restart workers around an external write; restore from backup; reconnect streams; exhaust budgets concurrently; inject hostile document instructions; and show an ambiguous action outcome without duplication.

Before claims of model portability: run the same contract and task suite against at least two cloud providers and one local model. Before calling a mode fully local: verify network egress and every configured fallback. Before claiming a performance benefit: publish the workload, environment, baseline, and failure rate.
