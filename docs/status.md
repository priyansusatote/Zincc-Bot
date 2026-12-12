# Zincc status

## Streaming Chat and reading experience · 12 December 2026

**Completed locally.** The UI batch covers live reply presentation, follow-up drafting, pausing auto-scroll, recovery, activity states, compact controls, code wrapping, a focused reader and route capability labels. The conversation directory now reports streaming support. Provider settings and tool grants stayed unchanged.

Production build, formatting and 48 Edge tests passed. The focused Java run had 61 passes and one environment-gated AG-UI image check skipped. The installed OpenRouter free route delivered ten deltas. TokenRouter DeepSeek returned one completed response. Each live check submitted one synthetic prompt and retained a separate draft. The final local layout probe found no page, transcript or composer overflow at 320, 390, 600, 960 and 1280 CSS pixels. Phone sizes were browser simulations. [Guide](modules/workbench.md#reading-and-drafting-in-chat) · [Learning note](learning-notes/100-streaming-chat.md)

## Workbench design and interactions · 12 December 2026

**Completed locally.** The authorized frontend batch covers shared controls, chat, agent conversations and runs, connectors, tools, workflows, research, documents, Studio and devices. Added browser-only sound and motion controls, a lazy interactive 3D welcome scene with local fallback, shared agent avatars and question navigation in Chat. No tool grants, routing behavior or provider configuration changed in this batch.

Production build, offline packaging and 47 Edge browser checks passed. The two focused inbox and navigation checks passed three more times each. The signed-in localhost check visited all nine workspace destinations, retained a draft, changed motion settings, checked a phone viewport and forced graphics loss. Screenshots use synthetic data. Physical mobile devices, screen readers and battery impact remain unverified. [Guide](modules/workbench.md#workspace-controls-and-feedback) · [Learning note](learning-notes/099-workbench-feedback.md) · [Decision](architecture-decisions/0036-workbench-feedback.md)

## Chat weather follow-ups · 12 December 2026

**Completed locally.** Chat routes short location changes using a minimal prior-mode hint and rechecks the preceding completed turn against saved history. On the installed workbench “what's the weather currently at pune” followed by “in delhi” returned two distinct Open-Meteo readings. Reopening the same chat and asking “what about Mumbai?” produced a third. Frontend build and all 45 Edge checks passed. The focused Java suite passed 11 checks with one AG-UI test skipped. This covers Chat weather continuity, not arbitrary tool transfer across conversations. [Learning note](learning-notes/098-weather-follow-ups.md)

## Chat routing and durable approvals · 12 December 2026

**Completed for the local batch.** Ordinary chat and native agent conversations can discover app actions and plans. Inventory reads configuration. Direct city weather, parallel public research, independent planning and critique, eligible agent team selection, progress replay and quiet tab revalidation share the existing workspace. Approved groups continue in Temporal. The encrypted checkpoint includes remaining dependent tasks. [Guide](modules/workbench.md#automatic-routing) · [Decision](architecture-decisions/0035-assistance-and-durable-plans.md) · [Chat learning note](learning-notes/096-chat-routing.md) · [Recovery learning note](learning-notes/097-tool-recovery.md)

**Verification.** Full Java verification ran 367 tests, 357 passed and 10 skipped. After tightening named-app ranking, all 17 focused Java checks passed. Edge passed 44 tests, including tab revalidation during an assisted response. The client contract, lint, type, production build and bundle checks passed. Initial JavaScript measured 94.8 KiB gzip. The installed workbench passed health and Flyway validation through V28.

**Live evidence.** The exact Rajkot question returned Open-Meteo data with local time, location and source. The access question returned five configured Context.dev actions, two ready native app types and no separate saved catalog links at check time. A live public research reply survived tab return and rendered four links. The browser closed after queue admission for two manually specified public reads, Composio Hacker News and Context.dev web search. A new browser recovered the completed checkpoint with two receipts, including after a subsequent service restart. Global tool search had suggested unrelated actions for a natural-language Hacker News request. With toolkit filtering and action ranking the same request selected HACKERNEWS_GET_TOP_STORIES first. No new account links or external business writes.

**Boundaries.** The server and Temporal must remain available or recover in time. Only admitted, reviewed actions continue. Dependent steps require review. Existing native GitHub access does not grant arbitrary GitHub catalog actions. Live MCP used Context.dev. Other registered servers were tested with a loopback fixture. The investigation did not qualify all providers, hosted failover, unrestricted background writes or a stronger paid model. Local evaluation does not establish routing accuracy across the catalog.

## Reviewed multi-app plans and hybrid memory · 12 December 2026

**Completed locally for this authorized batch.** The agent composer now supports plans of up to four actions. The browser runs each reviewed group in order and pauses at dependencies. Operator-approved MCP servers are scoped to one workspace. Semantic note search uses the pinned local worker, with keyword fallback. Automatic teams can assign three distinct reviewers. The five workspace screens add source export, PDF navigation, scene starters, device-specific receipts and workflow destination filters. [Guide](modules/workbench.md#plan-actions) · [Preview](design/action-plan.png) · [Decision](architecture-decisions/0034-action-plans-and-local-recall.md)

**Verification.** Java ran 364 tests with 354 passing, 10 skipped and zero failures. Edge passed 42 scenarios, including a lost response, a redacted dependency handoff and source export. Type checks, lint, contract generation, packaging, migration validation and local health checks passed. The initial JavaScript budget remains 95 KiB compressed, with 94.3 KiB measured. The aggregate budget increased from 220 to 228 KiB for the additional on-demand UI. The measured total was 224.7 KiB including a 3.0 KiB planner. All five installed workspace screens opened and an unsaved motion starter rendered.

**Live results.** A free model selected the correct two sources and exact Hacker News action. The test normalized inputs and reviewed both before submitting. The installed workbench completed a Composio public top-stories call and Context.dev web search with two receipts. Separately the existing GitHub connector returned a successful read of pull requests from the authorized test repository. No external business records were modified. A six-query comparison used four temporary private notes, removed afterward. [Retrieval results and Typesense decision](research/typesense.md)

**Limits and pending work.** At this earlier checkpoint, the plan coordinator required the open browser. ADR 0035 supersedes that limit for admitted groups. Partial successes are not undone. A new provider account or a new live write still needs separate consent. Custom MCP registration passed against a loopback HTTP fixture, with no new remote servers configured. The three-reviewer path used controlled model replies. Accuracy improvements beyond the small local retrieval sample are unproven. Hosted deployments, unattended generic actions and server-side recovery of the entire plan remain unqualified.

[Action plans](learning-notes/091-action-plans.md) · [Memory](learning-notes/092-semantic-memory.md) · [MCP](learning-notes/093-mcp-registration.md) · [Teams](learning-notes/094-review-teams.md) · [Workspace controls](learning-notes/095-workspace-journeys.md)

## Tool library, memory and workspace controls · 12 December 2026

**Authorized batch.** Expand the generic connector path, Context.dev research, user-controlled long-term memory, reviewer coordination and answer evaluation. Improve the five named work areas. Preserve local-only mode, narrow existing connectors, explicit consent and server-side dispatch. [Guide](modules/workbench.md#tool-library) · [Decision](architecture-decisions/0033-lazy-tool-routing.md) · [Research and references](research/tool-library.md) · [Synthetic screenshot](design/tool-preview.png)

**Implemented locally.** Composio v3.1 task matching, an exact-action shortcut, app and action pages, schema-based inputs, agent drafting, dedicated per-app authorization, one-use approvals and activity status. Context.dev MCP offers five types of research. An opt-in explanation sends an editable excerpt to the selected model once. Private notes are accessible from completed replies. Two-reviewer teams now split proposal and challenge. Eligible replies support a criterion-based second opinion with a required exact quote.

**Workspace controls.** Research adds an MCP source picker. Dashboard source search and chart ranking preserve the saved calculation. Studio adds palettes and timed playback. My devices filters by readiness. Workflow packs adds a searchable case queue. These changes reuse the existing report, renderer, runner and case services.

**Live evidence.** A natural-language task found Notion without account creation. The old v3 metadata returned an incompatible Hacker News action. The aligned v3.1 path completed model drafting, approval and an actual public top-stories read through the signed-in inbox. The final installed build also found the action by searching inside the app and rendered an explanation using only the public source name and count. Five Context.dev schemas loaded and a public MCP web search completed. The free TokenRouter route returned a quote-checked grade on a synthetic team response. No new private account was linked and no external business records were changed.

**Verification completed locally.** Java verification passed 347 tests with 13 skips and no failures. The frontend passed contract generation, type checks, lint, asset budgets and 40 Edge scenarios. The signed-in local workbench passed bundle and health checks. Flyway validated 25 migrations. Tests covered result redaction, single-use explanations, lost replies, cross-user attempts and grant replacement.

**Pending qualification.** A new OAuth grant and app-specific writes need provider consent and a suitable test account. Broad catalog coverage does not guarantee every action. Unsupported async and file operations, arbitrary MCP servers and unattended catalog dispatch remain outside the local implementation. Memory uses up to 64 curated notes with lexical matching. Reviewer fan-out remains at two. The judge uses the original route and has no independent truth source. Model quality calibration, production quotas, ticket cleanup and a wider backend review remain open.

[Tool routing](learning-notes/087-tool-library.md) · [MCP](learning-notes/088-research-mcp.md) · [Memory, teams and evaluation](learning-notes/089-memory-team-evaluation.md) · [Workspace controls](learning-notes/090-workspace-controls.md)

## Agent continuity and execution, 12 December 2026

Completed the authorized batch in the local workbench. The scope includes private conversation windows, automatic review teams, two additional Composio GitHub reads, inbox access to app discovery, durable activity streams and execution checks. [Guide](modules/workbench.md#agent-inbox) · [Timeline with synthetic data](design/agent-timeline.png) · [Decision](architecture-decisions/0032-agent-continuity.md)

Verification covered 342 passing Java tests with 13 skips, 39 passing Edge tests, generated contract checks, type checking, lint, asset budgets, migration through V23, installed bundle and health. The signed-in inbox showed an activity stream for a local memory lookup. Both additional GitHub actions returned HTTP 200 with empty lists on the linked test repository. Populated results and cross-repository rejection used fixtures. No GitHub writes were made.

A Gemma free request was rate limited. Two new local agents, Release editor and Quality reviewer, use the configured free TokenRouter route with no task grants. Release editor recalled a synthetic code in a compact follow-up. The first team attempt stopped on reviewer timeout. A shorter synthetic retry completed independent review and lead synthesis. The browser verified nine activity events and one of one reviews completed before synthesis.

Remaining limits include recency-based trimming, up to two tool-free reviewers, transient app results, a per-process stream cap and free-route availability. No general connector marketplace, cross-agent memory, automatic external writes or semantic answer grader is claimed. [Memory](learning-notes/083-conversation-window.md) · [Teams](learning-notes/084-automatic-reviews.md) · [Traces](learning-notes/085-run-traces.md) · [Connector reads](learning-notes/086-connector-reads.md)

## Agent inbox, 12 December 2026

Completed the inbox across the Spring Boot API and workbench. Select a saved agent, inspect its latest 20 tasks, follow an outstanding decision, quote a result or prepare an editable handoff. Private drafts stay in the mounted workspace. The inbox code and 1.5 KiB of compressed inbox styles load on demand. [Desktop example](design/agent-inbox.png) · [Phone example](design/agent-inbox-phone.png) · [Learning note](learning-notes/082-agent-inbox.md)

All 38 Edge tests passed, including dropped-response recovery. Production contract, type, lint and bundle checks passed. The backend suite recorded 337 passes and 13 skips. The installed check caught a missing authenticated route. After correcting it, the agent and session suites recorded 19 passes and one skip. On localhost the inbox loaded 19 agents. A synthetic local memory lookup completed, reopened by ID after reload and linked to current sources. Mobile verification used a browser viewport. Handoffs and retry failures used synthetic browser fixtures.

## Conversations, agent activity and app library, 11 December 2026

Completed the workbench interaction redesign. Chat displays model replies and app requests in the transcript. Agents have a selectable run reader and expandable observations. The app library supports action search, and tool pages offer keyboard navigation by section. [Tool activity](design/tool-call.png) · [Run reader](design/run-reader.png) · [App library](design/app-library.png) · [Learning note](learning-notes/081-conversations-and-tool-activity.md)

All 37 Edge tests passed. The production client passed contract, type, lint and size checks. On the installed localhost build, a signed-in check switched among 35 saved runs, exercised section navigation in five additional tools, searched for Slack by capability, read the authorized GitHub test repository and completed a synthetic chat turn on the free TokenRouter route. Phone width was checked in Edge. The existing backend contracts and provider grants were sufficient.

## Workspace activity and layout, 11 December 2026

Completed the workspace redesign. A new chat opens with task entry, direct shortcuts, reviews, active runs and saved agents. The agent page leads with its task form, Connections groups account status separately from setup, and a completed answer can be copied as Markdown. [Desktop](design/workspace-home.png) · [Phone](design/home-phone.png) · [Learning note](learning-notes/080-workspace-activity.md)

The production client passed its API contract, type, lint and size checks. All 37 Edge tests passed. The backend suite recorded 336 passes and 13 skips. The workspace artwork weighs 54.9 KiB. The installed build served the verified bundle. A signed-in check exercised morning setup, model selection and returning to an unsent draft at phone width.

## Chat and morning setup usability, 9 December 2026

Completed a focused frontend cleanup. The home shortcut opens setup directly, the review has its own model selection and the settings collapse after preview. Returning from schedule setup preserves draft edits. Removed unused orb styles and conflicting home layout rules. [Learning note](learning-notes/079-morning-workspace.md)

The production client passed its contract, type, lint and size checks. All 37 Edge tests passed. A signed-in local check verified direct entry, model choice, 375-pixel layout and unsent text recovery without submitting a preview or schedule. No backend behavior changed. Synthetic screenshots show [desktop](design/workspace-home.png), [mobile home](design/home-phone.png) and [mobile review](design/review-phone.png).

## Morning reviews and free routing, 9 December 2026

Implemented the approved chat-to-schedule morning review and added the explicit OpenRouter free route. Choose synced accounts, optionally include GitHub, preview priorities and editable drafts, confirm a schedule, run it immediately, inspect its latest result and pause it. [Guide](modules/workbench.md#morning-agent) · [Synthetic browser example](design/morning-agent.png) · [Scheduling note](learning-notes/077-morning-agent.md) · [Routing note](learning-notes/078-openrouter-free.md)

The installed workbench returned a synthetic chat reply through `openrouter/free`. On five sample Gmail and Slack items, `tokenrouter-deepseek-free` produced two follow-ups and two drafts. Initial trials on the free router, Lightning and Numes GLM Flash showed the source-only fallback. These individual observations are not benchmarks. GitHub participation used test adapters. No private feed content was sent in these checks, no live routine was created and no provider permissions changed.

Verification passed for the production frontend build and all 37 Edge tests. Maven reported 349 tests with 13 skipped, no failures and no errors. PostgreSQL tests covered explicit reader replacement, duplicate execution and access withdrawal.

The agent samples recent items. It cannot guarantee complete inbox coverage. Replies require manual delivery. The server must be online for timely runs. Broader autonomous delivery and arbitrary recurring workflows remain outside this batch.

## Conversation model selection and remaining work, 9 December 2026

Completed the ordinary chat picker update. All 36 Edge browser tests passed. The installed workbench restored the route of a saved chat after a different new-draft selection. [Implementation and reference review](learning-notes/076-chat-route-continuity.md)

The roadmap still includes live voice actions (P8), screen and meeting participation (P14), and portable agents and marketplace trust (P16). [Roadmap](phases/roadmap.md) Other gaps include hosted recovery and load qualification, additional native app drivers and broader account-backed actions. [Release gates](phases/p12-release.md) · [Device coverage](phases/p13-device-clients.md) · [Workflow coverage](phases/p15-workflow-packs.md)

## GitHub follow-ups and assistant replies, 8 December 2026

Completed the chat-to-issue lookup, contextual assignee clarification, filtered issue cards and structured rendering of streamed and saved replies. [Verification and limits](learning-notes/075-github-reads-and-replies.md)

## Daily briefing, 7 December 2026

A user can schedule a reviewed account selection, reopen the next active personal briefing from home, inspect its latest result and pause or resume it. Individual preview items can become editable follow-up tasks. [Use case, verification and limits](learning-notes/074-daily-briefings.md)

## Workspace home and workflow entry, 5 December 2026

The signed-in home opens a fresh draft with saved agents and outstanding decisions. The workflow library supports task search and reopening recent cases. Connected accounts and manual source briefings distinguish the user's own accounts from opt-in samples. [Implementation and acceptance](learning-notes/073-workspace-home.md)

## Chat actions, 5 December 2026

Added a multi-account briefing available from chat discovery or a direct shortcut, plus an editable handoff from chat to a saved agent with a linked run receipt. Scope covers synced Gmail, Google Calendar and Slack, and the existing agent and team run modes. [Verification and limits](learning-notes/072-chat-actions.md)

## Workbench redesign, 4 December 2026

The sign-in, chat, agent workspace and connector journeys share updated light and dark surfaces. New conversations expose available tools, long chats support jumping to the latest reply, and connector views preserve an unfinished account form. [Screenshots and learning report](learning-notes/071-workbench-redesign.md)

## Model output handling, 4 December 2026

Workflow drafts, GitHub intent, Studio and agent steps share strict object decoding. The workbench renders fenced code and recovers a damaged chat event from the saved conversation. [Implementation, verification and limits](learning-notes/070-model-output.md)

## P15 workflow packs, 3 December 2026

All nine workflow areas have a signed-in local implementation. Edge verified recording and export, PDF reconciliation, a workspace reservation and cancellation, a public filing lookup and model-assisted drafting. Local provider qualification included CalDAV, ERPNext email delivery and an HRMS applicant note. Hosted account qualification and the remaining production actions are open. [Per-pack acceptance and configuration](phases/p15-workflow-packs.md) · [Learning report](learning-notes/069-workflow-packs.md)

## Saved dashboard questions, 3 December 2026

Implemented the first Builder.io adoption candidate. The signed-in invoice fixture returned 17.00 USD and page 1 for three paraphrases on the TokenRouter free route. A browser regression covers independent tab selections, session revalidation, stale revisions and switching workspaces during a request. Broader mixed-tool privacy testing remains open. [Component report](learning-notes/068-dashboard-questions.md)

## P13 Windows and browser delivery, 2 December 2026

The installed Windows workbench, leased Paint drawing and Chromium selection handoff were exercised against the signed-in service. Mac, iPhone and Android trials are deferred by the owner. Additional native drivers, closed-app push and full-duplex voice remain open. [Qualification and remaining scope](phases/p13-device-clients.md)

## P12 local release and connector coverage, 1 December 2026

P12.1–P12.5 were authorized as a batch. Local admission, outage handling, schema upgrade, isolated restore, SSO, offline distribution and the six-cohort release suite were exercised. Public hosted qualification remains open. [Release evidence](phases/p12-release.md) · [Operator guide](modules/p12-operator-guide.md)

The workbench now shows setup and supported actions for four apps. Its Composio session exposes two GitHub actions. A separate disconnected CPU experiment exercised LFM3 against exact text, streaming, structured output and a synthetic tool call. [Connector note](learning-notes/064-connector-picker.md) · [Model report](research/p12-local-model.md)

## P11 workbench, 1 December 2026

Delivered the P11.1–P11.3 implementation for the currently available screens and deployed the signed-in local build. The production build passed its four byte budgets; all 19 Edge regressions passed. A live private draft was saved, approved and exported, and the actual agent queue and mobile device view were checked. Human usability observations, spoken screen-reader qualification and future expansion screens remain open. [Acceptance and screenshots](phases/p11-workbench.md)

## Connected-app discovery in ordinary chat, 30 November 2026

Completed the authorized Hermes-inspired discovery task for GitHub issues and the Gmail, Calendar and Slack feeds. The normal Send button routes the current message, displays the source and resolves ambiguous accounts before reading. Manual selection and direct model chat remain available. The production web build passed, all 17 Edge fixture tests passed, and Maven reported 115 passes and 10 skips. The local workbench serves the packaged build. Receipt-to-skill promotion and interrupted-agent recovery remain separate proposed tasks. [Workbench guide](modules/workbench.md#read-a-connected-account) · [Learning and verification](learning-notes/055-connected-tool-discovery.md)

Live Edge verification used the free TokenRouter DeepSeek route. Both an English typo and a Spanish paraphrase returned the expected issue in the test repository. An unsupported close produced an explanation and a conceptual question followed ordinary chat. [Live check](../frontend/tools/qualify-github-intent.mjs)

**Studio regression verification, 30 November.** Maven reported 125 tests, 115 passed and 10 skipped. The production frontend passed type checking, contract generation checks and lint. All 16 Edge regression tests at the Studio revision passed. The separate signed-in Studio check used live model inference, PostgreSQL and the local Temporal worker. No hosted GPU or raster inference service was used.

**30 November live check.** The locally deployed Studio completed the signed-in workflow through restore, import and targeted editing. Numes Ultra generated the new “Morning study” scene. GLM Flash changed a title and preserved the other source fields. Rate-limited, truncated and timed-out free-route attempts also occurred. No provider was switched silently by Zincc. [Rendering evidence](learning-notes/052-creative-rendering.md) · [Hermes Agent review](research/2026-11-30-hermes-agent.md)

## P10 Creative Studio, 29 November 2026

The whole P10 batch is authorized. The local workbench now has private versioned projects, brand and copy editing, native Office exports, vector graphics, short animated scenes, media jobs and workspace-scoped publishing. Tests cover conflicting edits, owner isolation, approval, revocation, external image-service contracts and stale render attempts. Word opened the synthetic DOCX. PowerPoint opened the ODP with eight editable objects on its sample slide. Edge decoded a two-second WebM with thirty video frames and recovered its WebGL view after forced context loss. Hosted GPU and live raster-provider qualification remain open. [Acceptance and remaining work](modules/creative-studio.md) · [Paradev review](research/2026-11-29-paradev.md)

## GitHub request interpretation, 29 November 2026

The GitHub chat panel sends free-form requests to the selected planner. The model can choose a repository issue list, prepare a draft, or return a clarification or an explanation of available operations. The workbench labels the repository on reads. Existing approval and account checks remain in Spring. [Workbench guide](modules/workbench.md#read-a-connected-account) · [Learning and verification](learning-notes/050-github-intent.md)

## GitHub issue pilot, 28 November 2026

The local signed-in Connections and Chat panels now offer GitHub issues for the configured repository. Composio returned a consent link for a temporary GitHub session restricted to listing and creating issues. Public GitHub metadata confirmed that Issues is enabled on the supplied repository. PostgreSQL tests cover member isolation, revocation and duplicate approval after an uncertain provider reply. Edge tests exercise the preview and receipt. On 29 November the signed-in workbench listed zero open issues, submitted the exact user-approved issue once and displayed its receipt. A separate GitHub API read confirmed one matching open issue with the approved title and description. [Verified issue](https://github.com/priyansu070/test/issues/1). [Workbench guide](modules/workbench.md#read-a-connected-account) · [Learning note](learning-notes/049-github-approval.md)

## Connected apps in chat and connector review, 28 November 2026

Completed the signed-in workbench audit and the scoped connected-app read. The packaged workbench listed five explicit model routes and four planning frameworks. A live Edge session sent a synthetic request to the TokenRouter DeepSeek route. Spring accepted its tool choice and Edge displayed three sample items. The Java suite reported 119 tests, 10 skipped and zero failures or errors. All 14 Edge fixture tests passed. The signed-in check caught an omitted Spring Security route matcher. Both endpoints have authenticated matchers and the POST requires CSRF.

Hosted connector expansion remains proposed. The next acceptance journey covers an authorized cross-app briefing and follow-up. [Audit](research/2026-11-27-live-capability-audit.md) · [Composio and Nango evaluation](research/2026-11-28-connector-strategy.md) · [Learning note](learning-notes/048-chat-connected-apps.md)

## Workbench redesign, 27 November 2026

The conversation composer, workspace navigation, agent roster and mobile menu now run in the existing client. Feature availability still comes from the workspace API. [Workbench guide](modules/workbench.md) · [Component note](learning-notes/047-workbench-navigation.md)

Completed. Thirteen Edge tests passed against fixture APIs. Contract, TypeScript, lint and production packaging checks passed. The local Spring service reported healthy and served the new bundle at `/workbench/`.

## Workbench improvements, 27 November 2026

The authorized OpenMausBot follow-up covers engine selection and allowance display, a cross-agent decision inbox, and recovery guidance for supported device jobs. [Operator walkthrough](modules/phase-nine-builder.md#decisions-and-device-recovery) · [Component note](learning-notes/046-workbench-decisions.md)

Completed. Java verification passed 107 tests with 10 skipped. All 12 Edge workbench tests and 13 runner tests passed. Contract generation, type checking, lint and production bundling passed. The allowance display used synthetic provider observations.

## Phase 9 in progress, 26 November 2026

The paired engine workbench now delivers private text tasks to a member’s Windows runner. A live Antigravity run selected Gemini 3.8 Flash and completed with a stored result. OpenCode Free returned HTTP 429. Direct ChatGPT live verification awaits a completed provider consent callback. [Paired delivery](learning-notes/045-paired-engine-delivery.md) · [Reference decisions](research/2026-11-26-opencode-appubot.md)

The whole P9 batch is authorized. P8 follows P10. The local workbench delivers the three bounded framework adapters, authenticated AG-UI text replay, version comparison and restoration, and the private engine-picker fixture. Real provider account connections are at different stages of qualification. The first OpenCode attempt did not confirm completion. A subsequently authorized check identified a provider rate limit. [Task and provider evidence](modules/phase-nine-builder.md)

## Phase 7 local workbench and evaluation

**Numes follow-up, 24 November.** Both optional free routes completed signed-in chat. Nemotron Ultra completed a structured single-agent run and a two-reviewer team with a verified stored merge. GLM Flash's team failed. Across 18 tool-discovery trials per route, Ultra completed four correctly and GLM Flash one. Seventeen trials ended with HTTP 503. Direct remains the active strategy. [Results](phases/p7-evaluation.md#numes-free-models) · [Learning note](learning-notes/041-numes-route-qualification.md)

The user authorized P7.1–P7.4 as one batch on 24 November. Bounded team runs, local and model reviewers, cancellation fencing, conflict resolution, cached source-linked memory and the offline evaluation ledger are implemented. The signed-in local team completed two deterministic reviews and preserved both results. The model-backed workbench probe recorded provider rate limits. The separate discovery comparison retained direct calls on all live model routes. P8 has not started. [Try P7](modules/phase-seven-agents.md) · [Model evidence](phases/p7-evaluation.md).

## Phase 6 batch authorized on 23 November 2026

P6.1, P6.3 and the curated P6.4 browser handoff are implemented locally. P6.2 passed a single-sandbox Docker Cloud benchmark. Independent-tenant isolation and interruption recovery remain open. The signed-in workbench produced a real one-file count through a paired local runner. The cloud test resource was deleted and its absence verified. [Setup and qualification](modules/phase-six-runners.md)

Updated: **24 November 2026**.

## Completed Phase 5 local workbench batch

On 23 November the user authorized P5.1–P5.5, including the calendar subtask. The local delivery covers account registration and sync, Slack events, Calendar deltas, curated MCP, declarative skill versions, durable time/event triggers and receipts. [Operator guide and provider setup](modules/phase-five-integrations.md) · [Architecture decision](architecture-decisions/0016-private-integrations.md). External Google and Slack account qualification requires provider app setup and browser consent. The workbench labels synthetic accounts explicitly. The signed-in Edge journey synchronized three sample providers, produced a daily briefing through the isolated MCP server, delivered a changed-source briefing, refreshed the existing dashboard to 17.00 USD and preserved receipts across reload. All three example routines were paused after verification. The Java suite exercised 97 passing cases with four optional probes skipped. Nine frontend regressions passed. After provider credentials were configured, a signed-in browser confirmed that Gmail and Calendar authorization were available. A subsequent consented Gmail first sync advanced across multiple pages. The workbench now shows committed-item progress and preserves categorized chat interruptions. [Learning note](learning-notes/032-sync-progress-and-model-failures.md). Slack authorization needs a registered HTTPS callback.

## Completed Phase 4 batch

The user authorized P4.0 through P4.4 as one batch. P4 ships a pinned, fixed-purpose local worker, PDF ingest with page provenance, private hybrid retrieval, deterministic table analytics and persistent dashboard revisions. The local slice supports digital PDFs, bounded English OCR and single-page ruled tables. The public hostile-tenant gate remains part of P6. [Run and verify](modules/private-knowledge.md) · [Architecture decision](architecture-decisions/0015-private-document-pipeline.md).

## Completed Phase 3 batch

The user authorized P3.0–P3.4, including P3.4a, as one batch on 23 November. The acceptance gates cover immutable definitions, durable dispatch, bounded steps, exact approvals, connection revocation and a sandbox connector receipt. The six tasks are complete for the documented single-process, sandbox-qualified deployment. [Use the agent workbench](modules/phase-three-agents.md).

## Completed Phase 2 batch

**P2.3–P2.5 complete.** The workbench resolves route presets, supports deployment-wide local-only inference and offers cited public research. Flyway V5 persists available model usage with conversation outcomes. A frozen evaluation manifest and an offline statement reconciler ship with the batch. [Routing](learning-notes/013-route-selection.md) · [Research](learning-notes/014-cited-search.md) · [Evaluation and costs](learning-notes/015-evaluation-accounting.md)

The user authorized the remaining Phase 2 batch on 22 November. Scope covers P2.3 model selection and local privacy, P2.4 bounded cited public-web research, and P2.5 the frozen evaluation and usage reconciliation baseline. Acceptance follows the three entries in the [roadmap](phases/roadmap.md). P3 was subsequently authorized on 23 November.

**P2.2 implemented.** Private conversations persist in PostgreSQL and resume in the workbench from a cursor or snapshot. [API and limits](modules/conversations.md) · [Learning report](learning-notes/012-conversation-replay.md).

**P2.1 gateway implemented.** Protocol fixtures cover OpenAI, Anthropic, Ollama and OpenRouter. The live one-word greeting passed through Zincc using the free NVIDIA Nemotron 3.5 Lightning route on OpenRouter. [Configuration and smoke test](modules/model-gateway.md) · [Gateway learning note](learning-notes/010-model-gateway.md) · [OpenRouter learning note](learning-notes/011-openrouter.md). The [Firecrawl and TurboQuant review](research/2026-11-19-firecrawl-turboquant.md) adds evidence freshness and coverage to P2.4 and a controlled KV-cache experiment to L-INFER-01.

**P1.4 completed on 18 November 2026.** The React workbench is available in the optional same-origin JAR. A frozen install, generated-contract check, type check, lint, production bundle, five Edge browser tests and eleven Java tests passed. The packaged service loaded in Edge. Browser interaction tests used fixtures; backend authorization tests used PostgreSQL and a local OIDC issuer. [Workbench and preview](modules/workbench.md) · [Learning note](learning-notes/009-workbench.md).

## Prior planning and reference work

**18 November reference review:** completed the [Agent-Reach source review](research/2026-11-18-agent-reach-review.md), with optional feature recommendations isolated in the addendum. Recorded 3D Fluffy for final P11 mascot/visual polish; its page was not retrievable. The user is still reviewing the plan. No build, installation or mascot production is authorized by these references.

**Latest reference/scope clarification, 16 November:** completed scoped [LoopForge](research/2026-11-16-loopforge-review.md) and [DuskBot](research/2026-11-16-duskbot-review.md) research, including new-feature recommendations. Clarified that users define their own agents; learning-note examples are illustrative. Added the expressly requested [existing AI plans/engines proposal](modules/connected-ai-engines.md), ADR 0009 and P9.5–P9.9. All changes are documentation only; the user is still reviewing and has not authorized building.

**Subsequent authorized reference check, 16 November:** inspect n8n-io/nod while the user reviews the finalized plan. Completed a [pinned, scoped source review](research/2026-11-16-nod-review.md). Proposed refinements are isolated in that addendum; the main plan and application code were not changed. Build approval remains pending.

**Latest authorized scope, 16 November:** complete the deeper product/architecture review and edit documentation only, including AG-UI and the repeated OpenMausBot reference. **Review complete; plan ready for user approval. Application implementation remains unauthorized.** Start with [the final review](PLAN-REVIEW.md).

Research the supplied references and produce a detailed project plan before application development. Audience: individuals, teams, and self-hosted/local users (“all”). Main backend: Spring Boot. Product name: Zincc; “Neurex” in the supplied teaching template is treated as the same project.

Current discussion clarification: confirm actual action-taking, multiple persistent agents, concrete connector targets and runtime roles. The user requests previously deferred features as part of the full flagship scope. This updates the proposal; it is not implementation approval.

Latest clarification: make system design and advanced AI learning coverage explicit, including inference/KV caching, graphs/GraphRAG, fine-tuning, orchestration, HITL and evaluations. The plan remains unapproved for application implementation.

Latest feature addition: research the supplied procedural ocean example and add prompt/HTML-generated scenes plus video export to the proposed scope. This is the Scene Studio planning revision, not an application implementation task.

## Completed

- Agent-Reach: pinned source inspection, license/coverage ledger and recommendations for broader research access, honest evidence coverage and connector diagnostics. No upstream code copied or run. 3D Fluffy recorded as a deferred design reference, not a visually verified or reused asset.

- LoopForge/DuskBot reviews with pinned commits, scoped file coverage, reuse categories and limitations. Verified relevant official-provider integration documentation. No upstream code copied, installed or run; no provider login or real inference test. DuskBot live website was unavailable to the web tool, so its repository website source supplied the limited site review.
- Custom-agent scope clarified in the initial learning note and product scope. Existing-plan/engine support added as a proposal alongside API/local routes; current preview and hosted-edition limitations recorded. Other newly suggested workflow/import/readiness refinements are recommendations, not completed features.

- Nod research: architecture-sensitive source paths, source/license caveats and reuse categories recorded. No upstream code copied, installed or executed. Prepared-work, memory/style and credential-recovery refinements await review; no new implementation authorization is inferred.

- Deeper review of product features, personal/team/local profiles, architecture, stack, scale, security, AI/retrieval/media, operations and delivery dependencies. Added operations and AG-UI contracts, ADR 0008, a final review/concern register and A–L planning note.
- Corrected early isolation, agent-definition and connector prerequisites; brought evaluation/privacy/restore checks into introducing tasks. Retained full requested scope and task-by-task approval.
- Additional pinned OpenBot/AG-UI source inspection and selected Timon/Rakazo/OpenMausBot/Kiri follow-up; rechecked sandbox/harness/MCP/Temporal sources. [Evidence and limitations](research/2026-11-16-architecture-follow-up.md).
- Selective 16 November version refresh: Maven 3.10.1, React 19.3.1, Vite 8.3.8 and pnpm 12.21.0. Unrefreshed entries remain dated observations, not claims of latest patches.

- Reviewed four user-supplied UI screenshots and recorded attachment-specific patterns in the workbench design note. Refined the proposed personal view to agent roster plus conversation with a contextual third pane; no new mockup or application code generated for this clarification.

- Additional reference review: pinned five public source snapshots outside the product, read all 16 Superbot source/build files and selected paths in the larger repositories. [Coverage and findings](research/2026-11-16-agent-repositories.md). No upstream code executed or incorporated.
- Windows Paint journey and enforced takeover clarified in P13.2; generated [workbench concept](design/workbench-concept-01.md). Plan remains unapproved; no product runtime exists.

- P0.1 planning artifacts: product plan, system architecture, four module specifications, observed version baseline, reference/platform research, scoped roadmap, six proposed ADRs, development rules, and initial learning note.
- Official-source research and selected relevant source/document inspection. All supplied reference names/links have an entry; repeated OpenBot links are consolidated.
- Distinction between proposed ideas, direct reuse, vendor claims, and independently tested behavior. No upstream code/skills copied or executed.
- Planning clarification: action/workflow acceptance map, named connector waves, full-scope expansion epics P13–P16, and updated final polish/qualification order. See [scope and connectors](product-scope-and-connectors.md) and [learning note](learning-notes/001-scope-clarification.md).
- Learning clarification: [coverage matrix and eight lab proposals](learning-roadmap.md), component teaching rules and qualification notes. See [revision learning note](learning-notes/002-learning-coverage.md).
- Scene Studio clarification: resolved the original ocean project, reviewed selected source and licenses, added [the feature specification](modules/scene-studio.md), proposed ADR 0007, P10.3a–P10.3h and learning coverage. See [planning learning note](learning-notes/003-scene-studio-planning.md). No upstream code or skill copied or run.

## Verification

**P4, 23 November.** The Workbench JAR passed verification with 89 passing Java tests and four opt-in checks skipped. The document tests used PostgreSQL, the pinned worker image, real local embeddings and a synthetic rasterized PDF. The isolation probe verified the non-root UID, empty route table and absence of product credentials and the Docker socket. The nine Edge regression tests passed. A separate signed-in Edge run verified upload, retrieval, source page text, exact decimal totals, revision persistence and filtered CSV. Flyway V7 is applied to the local workspace. [Run and verify](modules/private-knowledge.md)

**P3, 23 November.** Verified local browser sign-in, persistent chat and cited public research with Docker PostgreSQL and Keycloak. The live agent panel created an immutable definition and a waiting proposal. With Temporal stopped, two submissions of one request left one queued run. Restarting Temporal and the worker recovered that run and the earlier wait. Exact approval created one sandbox task with a matching provider receipt. Replaying the outbox entry after completion preserved that single write. A free-model planning run completed with a one-step final response. The final build passed 86 Java tests including the real Temporal worker replacement test, with three opt-in P2 provider probes skipped. Nine Edge regression tests passed. PostgreSQL and HTTP protocol fixtures cover stale approvals, grant replacement, cancellation, no progress, token refresh, ambiguous writes and later reconciliation. [Component guide](modules/phase-three-agents.md)

**P2 closeout, 22 November.** The final workbench build passed 79 Java tests with three opt-in probes skipped. All eight installed-Edge tests passed against the production frontend bundle. The generated API check, type check, lint and three Python reconciliation tests passed. The baseline includes 40 passing deterministic cases and 20 future PDF/inbox cases. Separate live checks exercised the Wikipedia adapter and the two free OpenRouter routes. The Firecrawl v2 adapter passed HTTP fixture tests; hosted billing and live Firecrawl remain unqualified. A real offline Ollama model and a live billing statement were unavailable for this qualification. [Test definitions and limits](modules/phase-two-evaluation.md)

**P2.2, 21 November.** The workbench-profile JAR passed Maven verification. Of 33 Java tests, 32 passed and the opt-in live-provider test was skipped. All seven Edge tests passed against the production frontend bundle with fixture HTTP responses. The backend HTTP tests used PostgreSQL, a local OIDC issuer and a loopback model server for streaming and text-only routes. The frontend contract check, type check, lint and build passed.

**P2.1 OpenRouter follow-up, 19 November.** The opt-in Lightning greeting passed. The Gemma greeting failed twice, with HTTP 429 observed in a separate request to that route. The workbench-profile regression suite passed 30 tests and skipped the opt-in smoke test.

**P2.1, 19 November.** Maven verified the workbench-profile JAR and formatting. Of 29 Java tests, 28 passed and the opt-in live-model smoke test was skipped. Seventeen passing tests cover route configuration, gateways and HTTP protocol fixtures. Eleven cover the previous foundation, identity and workspace components. The default local Ollama port refused connections. All 268 local Markdown links resolved.

**18 November Agent-Reach/design-reference check:** 43 Markdown files and 200 local links checked; no broken targets, unbalanced fences, trailing whitespace or missing A–L learning sections. The existing concept PNG remains the only non-Markdown project file. No application/upstream tests or live source integrations ran.

**LoopForge/DuskBot and connected-engine proposal check, 16 November:** 42 Markdown files and 197 local links checked; zero broken local targets, unbalanced fences, trailing-whitespace issues or missing A–L learning sections. The only non-Markdown project file remains the existing concept PNG. No application, upstream, provider-account or operating-system integration tests ran.

**Nod addendum check, 16 November:** 38 Markdown files and 171 local links checked; no broken local targets, unbalanced code fences or trailing whitespace. The sole non-Markdown project file is still the existing concept PNG. This check did not execute upstream or application tests.

**Final deeper-review check, 16 November:** **37 Markdown files and 169 local links checked; zero broken local targets, unbalanced code fences, duplicate subsection headings, trailing-whitespace issues or missing A–L learning sections.** A direct filesystem check includes untracked documents. The sole non-Markdown project file remains the existing concept PNG; no application source or dependency files were added. No runtime, upstream, integration, load, security or compatibility tests ran. AG-UI's partial Windows checkout limitation is recorded in the source ledger and does not affect the inspected TypeScript files.

The earlier 16 November addition passed validation across **31 Markdown files and 112 local links**. These are historical counts; the deeper review adds documents and receives a fresh check below. Static review is not execution evidence; upstream test excerpts were read but not run.

The Scene Studio revision passed validation across **28 Markdown files and 103 local links**: no broken local targets, unbalanced fences, duplicate subsection headings, trailing-whitespace issues or missing A–L learning sections. Zero non-Markdown application/experiment files exist. Earlier notes retain their historical validation counts. No runtime, integration, performance, security, model-quality, rendering or training tests have run. Direct document checks include untracked files; git diff --check alone does not inspect those files.

## Pending

- P9.5–P9.9 connected-engine tasks: proposed, individually unauthorized; provider/deployment eligibility, stable protocol/version qualification and live-account verification remain gates. LoopForge and optional DuskBot feature recommendations await user review.

- P6.2 public qualification, P8–P12 and expansion epics P13–P16 remain open. Execution order is P1–P10, then P13–P16, final P11 polish and full P12 qualification.
- Exact dependency locks and compatibility tests at the component's introduction.
- Pinned source/license/security review for any actual upstream code reuse.
- Scene Studio P10.3a–P10.3h: pending prerequisites and individual authorization, including GPU sandbox and render-adapter qualification. The ocean demo's size, performance and reported creation time have not been reproduced.
- L-RAG-01, L-GRAPH-01, L-INFER-01, L-TUNE-01, L-PREF-01, L-MAS-01, L-DIST-01 and L-SEC-01: planned hands-on labs; pending prerequisites and individual authorization. No lab result or production benefit is claimed.

## Decisions still open

Hosting budget and region; identity provider; initial production accounts/API access; local CPU/GPU/OS capabilities; object-storage implementation; product license; distribution channels. These affect later implementation but do not block completion of this plan.

## Research limitations and follow-ups

- Proprietary product internals were not available. Public feature documentation was reviewed, not reverse-engineered or benchmarked.
- Every supplied repository was considered, but this is not a line-by-line audit of all repositories. The large awesome-llm-apps collection received a catalogue review plus selected deeper samples.
- OpenBot's documented approval source path was absent; the pinned checkout now confirms backend images rather than a server source tree, with separately licensed Intelligence. Backend enforcement remains unverified. Cloudflare's linked AI-AND-LLM.md path remained unavailable in the earlier review.
- Muse's dynamic product page exposed limited readable text; official announcement/indexed official material supplied the usable evidence.
- Hygen and TencentDB were inferred from abbreviated names; their exact resolutions are documented. PilotDeck's truncated link was resolved.
- License metadata is provisional until an exact revision and all relevant files/dependencies are checked. PilotDeck/VoiceStudio reuse needs particular attention before any incorporation.

## Stop point

The next implementation task awaiting authorization is P6.1, the general sandbox broker. P5 production operations and live provider qualification are tracked in the [integration guide](modules/phase-five-integrations.md).

Hardware, hosting budget/region, identity provider, license and API access remain task-specific decisions documented in the final review.
