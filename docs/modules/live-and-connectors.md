# Live actions, connectors, plugins, and automations

## Chat routing

AssistedChat accepts only bounded modes. Automatic public research sends the topic without chat history to Context.dev web-search when configured, otherwise to WebResearch. The planner runs alongside retrieval. The selected model synthesizes evidence. A difficult reasoning turn can run planner and critic in parallel. Optional `zincc.assistance.reasoning-route` must be a configured text route on the selected provider. Otherwise the selected route handles all roles. Each role can consume model quota. Ordinary chat remains available with discovery off. Local-only disables hosted tools. The current weather path follows the public research flag and uses [Open-Meteo current conditions](https://open-meteo.com/en/docs) and [geocoding](https://open-meteo.com/en/docs/geocoding-api). This endpoint is for [non-commercial development](https://open-meteo.com/en/terms). Disable public research or arrange suitable service terms and configure a licensed endpoint before commercial deployment.

## Operator MCP registration

An operator can supply `ZINCC_MCP_SERVERS` as a JSON array and restart the service. Each server belongs to exactly one workspace, with a unique lowercase identifier, endpoint and allowed tool names. Example for a loopback test server

```json
[{"id":"catalog","workspace":"00000000-0000-4000-8000-000000000001","url":"http://127.0.0.1:9000/mcp","tools":["lookup"]}]
```

Replace the example workspace and URL with the intended registration. If needed provide the service's bearer token through `ZINCC_MCP_CATALOG_TOKEN` on the backend. No token is required for a trusted unauthenticated local server. Never include credentials in URLs. The identifier must match `[a-z][a-z0-9_]{0,30}`. Use only service accounts whose allowed operations can be shared with every member of that workspace. Rotate the token or remove the registration and restart to change access.

Open **Tool library → mcp.catalog** to list tools, or use the exact action in a manual plan. The adapter supports up to 12 registrations, 100 allowed tools per registration and eight pages of discovery. It uses HTTP JSON-RPC with the 2025-11-25 protocol, and handles bounded JSON replies or simple finite SSE bodies. It does not provide stdio installation, OAuth negotiation or persistent streaming. External servers require HTTPS. In local-only mode use only a trusted literal 127.0.0.1 endpoint that independently enforces offline processing. [MCP transports](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) · [Tool listing](https://modelcontextprotocol.io/specification/2025-11-25/server/tools)

**Plan actions** adds a plan operation to the same API. It proposes tasks and dependency pauses. The browser prepares previews. The queue operation binds the approved group to its first ticket and retains any later tasks for fresh review. Use runs and resume to retrieve progress. Configure a persistent 64-hex-character ZINCC_CONNECTION_KEY for AES-GCM and run the agents worker with Temporal. Loss of this key prevents recovery. Submitted groups have a 30-minute window to begin each call. The worker stops on unconfirmed dispatch. [ADR 0035](../architecture-decisions/0035-assistance-and-durable-plans.md) [User flow](workbench.md#plan-actions)

**12 December 2026 · Local implementation.** [Tool library](workbench.md#tool-library) adds dynamic catalog calls alongside existing typed connections. [ADR 0033](../architecture-decisions/0033-lazy-tool-routing.md) describes the dispatch boundary. The `agents` and `oidc` profiles require migrations through V28. Set `COMPOSIO_API_KEY` and/or `CONTEXT_DEV_API_KEY` server-side. The local-only flag disables both. Tool metadata, session management and session execution need project permissions. Provider consent, scopes and account availability vary by action. The catalog does not confer access.

For an app named in a request the router may return a toolkit hint. Accept normalized names only if the words occur in the request. Try up to three pages of [Composio's toolkit-filtered tools](https://docs.composio.dev/reference/api-reference/tools/getTools) and supplement larger catalogs with a scoped session search. Rank action identifier overlap first, then display name and description matches. The shortlist is capped at six. If the inferred slug is wrong, use Browse apps. General requests still use session search. Explicit action IDs skip ranking.

POST `/api/workspaces/{workspaceId}/integrations/tools` requires authentication, workspace membership and CSRF. Use status, search, browse, inspect, connect, verify, unlink, draft, preview, execute and explain as documented in the OpenAPI contract. The limits are eight concurrent requests per process, 120 previews per caller/workspace per rolling hour, 16,000 input characters for arguments and 32,000 response characters plus truncation marker. Ordinary forms cover the first ten supported scalar fields. The server checks required and top-level argument types and rejects credential-shaped keys recursively. Provider validation handles deeper constraints. This is a synchronous JSON integration. Async jobs, uploads, user-supplied MCP URLs and arbitrary unreviewed writes remain outside this path.

**P5 implementation.** Read the [local connections and routines guide](phase-five-integrations.md) for the verified slice and OAuth setup. The following sections describe the broader product design.

**Agent inbox and Chat.** App discovery supports the existing Gmail, Slack and Calendar reads and the linked GitHub repository. The GitHub session allows issue listing, approval-bound issue creation, and the added `GITHUB_LIST_PULL_REQUESTS` and `GITHUB_LIST_COMMITS` reads. The server pins the account, checks repository URLs and rechecks the connection after each read. Each activity request returns at most ten rows. Results are transient. See the [workbench guide](workbench.md#agent-inbox).

**Proposed design.** A single action system serves typed chat, scheduled work, and live voice.

## Connection architecture

A connector implements authorization, capabilities, typed reads/writes, pagination, rate limits, incremental sync, revocation, health checks, and receipts. Initial priorities are email, Slack, calendar, then files, GitHub, Notion, and other demanded services. User credentials and provider developer-app setup are required at integration time; no accounts are assumed connected now.

The complete current target list and delivery waves are maintained in [action scope and connectors](../product-scope-and-connectors.md). Later business/life integrations are part of the requested full product, with provider-specific access qualification.

Store a connection's owner, workspace sharing policy, granted scopes, expiry, resource selection, sync cursor, and secret reference. Multiple accounts from one provider remain distinct. Team agent access is the intersection of agent grants, workspace policy, and the connection owner's allowed resources.

Also evaluate the initiating caller or explicit service delegation and output audience under [ADR 0008](../architecture-decisions/0008-delegated-authority-and-data-sharing.md). P3.4a establishes this minimal contract; P5 expands it. A shared mailbox can use an assigned service identity, but sharing an agent does not automatically share a personal mailbox.

Prefer event-driven incremental sync over frequent full scans. Track provider event IDs and cursors, handle duplicate/out-of-order events, reconcile periodically, and expose stale or revoked status. Rate limits use bounded retry with jitter and provider hints. A partial Slack failure must not become “no new messages.”

Handle expired cursors with a bounded resync, renew expiring subscriptions and separately track data freshness and ACL freshness. Recheck authorization before delivering indexed content; when source permissions are stale/unknown, deny sensitive retrieval until reconciled. Define reconnect behavior per provider so resync does not resend old notifications. Deduplicate under connection/account scope, not a provider-wide ID alone.

## MCP, AG-UI, and A2A

These protocols serve different boundaries:

- **MCP** supplies tool/resource capabilities. The [current specification](https://modelcontextprotocol.io/specification/latest) resolved to 2026-07-28 during research. Core requests are self-contained; extensions such as tasks, skills, or embedded apps require explicit support. Maintain adapters for supported older servers and negotiate capabilities. Do not assume every MCP server has durable task support.
- **AG-UI** supplies agent-to-interface events and interaction patterns. It does not itself provide tenant isolation, durable execution, or action authorization. [Official introduction](https://docs.ag-ui.com/introduction).
- **A2A** is a candidate for cooperation with external agents. Treat remote agents as separately trusted services with explicit identities and capability contracts. Do not equate a remote task result with a verified local action. [Official specification](https://a2a-protocol.org/latest/).

Remote MCP servers get network and credential scope, health checks, timeouts, schema validation, pinned versions where available, and an approval mapping. Local stdio servers execute in a restricted process/sandbox, never inside the API server. Tool descriptions and returned content are untrusted. Cap payloads and tool counts; load only relevant metadata into model context.

The [AG-UI adapter contract](agent-ui-contract.md) adds specific event/state/HITL mapping and version gates. A UI approval response is input to the authenticated action service, not a grant by itself. MCP credentials are audience-bound; tool schema/permission changes invalidate affected approvals and require requalification.

The proposed plugin manifest includes package ID/version, publisher, integrity digest, license, instructions, tool schemas, UI assets, runtime/dependencies, network/data permissions, credential needs, compatibility, and tests. Install, update, rollback, and uninstall are separate operations. Updates that broaden permissions require a fresh grant. Begin with curated packages, then customer packages, then a marketplace after governance works.

P5 may initially support declarative skills and approved fixed tools. Third-party executable packages and build/install hooks require qualified P6 isolation before import or execution. Freeze each active run's package revision; an update applies to new runs, while a security revocation can stop affected active runs. Track dependency reachability, uninstall data policy and emergency package disablement. Never infer runtime safety from a signature alone.

## Automations

An automation is a versioned trigger + filter + agent/workflow + scope + budget + output destination. Examples: daily inbox briefing, notification on a monitored source change, monthly report refresh, meeting prep, or developer issue triage.

Time triggers specify IANA time zone, daylight-saving behavior, missed-run policy, overlap policy, and maximum catch-up. Events require deduplication and a stable causal ID. Avoid automation loops where the agent's own write triggers itself repeatedly. Set frequency, runtime, and spend ceilings.

Support dry-run preview, pause, disable, trigger history, failure notification, and safe manual replay. Durable scheduling is introduced before customer-facing always-on promises. A user laptop that is asleep cannot execute local jobs; show whether work waits, skips, or runs elsewhere according to explicit policy.

Standing grants can allow bounded routine actions. Sending a first-time message to a new recipient or changing scope may need a decision even if drafting and reading were preauthorized. Policy state is evaluated when dispatch happens, not only when a schedule was created.

## Live voice execution

Use a WebRTC media layer, with [LiveKit Agents](https://docs.livekit.io/agents/) as the first candidate. Spring remains the policy/run authority; a media worker handles audio timing, turn detection, STT/TTS or a realtime speech model. Start with a replaceable STT → agent → TTS path and compare with realtime models for latency and quality.

Example flow:

1. User starts a session; authorize microphone and selected workspace/agent. Issue short-lived media credentials.
2. Speech becomes a stable utterance/intent ID. Acknowledge while a durable task begins.
3. Read Gmail and Slack concurrently through existing grants. Tag results with source, account, as-of time, and availability.
4. Summarize concisely, show result cards, and retain a typed transcript according to policy.
5. “Draft a reply” creates an editable draft. “Send it” binds to the exact visible draft and recipient; dispatch follows current policy.
6. If the user interrupts, stop speech playback promptly. Cancel pending work where possible, but explain any action already committed.

Separate audio cancellation, task cancellation, and external action reversal. Barge-in cannot unsend an email. Deduplicate repeated utterances/reconnects. If a result arrives for an obsolete question, don't speak it over the new answer. Long tools may finish asynchronously with a clear state card.

Handle noisy audio, partial transcripts, uncertain names/dates/amounts, headset changes, dropped connections, provider timeouts, and mixed Hindi/English. Confirm ambiguous action-critical fields. Never require voice for essential controls; provide keyboard/text and accessible status.

Voice privacy: explicit recording controls, visible microphone state, configurable retention, source-aware redaction, and no voice cloning without permission. An avatar option and meeting participation are included in the full requested scope, with later implementation tasks. Mercor is an interaction reference for conversational pacing, not evidence of an action framework we can reuse.

## Artifact and media workers

Document creation uses structured content → format renderer → preview → validation → versioned artifact. Provide editable source plus PDF/export where useful. Publishing or sending an artifact is a separate governed action.

Images route to image models or local engines. Audio production may integrate a user-controlled service. Video combines source scenes/assets, media processing, and a suitable generation provider; preserve prompts, sources, licenses, and editability. [Hyperframes](https://github.com/heygen-com/hyperframes) is a candidate for HTML-based renderable video scenes, not a general video-generation model.

Run renderers and untrusted HTML in isolated workers. Set duration/resolution/compute limits, prevent remote asset exfiltration, verify output playback and page layout, and avoid treating a successful process exit as a usable artifact.

## Acceptance journeys

Test live read with one provider down; duplicate “send” after reconnect; barge-in before and after dispatch; revoked OAuth during a call; time-zone/DST scheduled run; repeated webhook; sleeping local machine; plugin update with new permissions; MCP malformed output; and a task continuing after a call ends under the chosen policy.
