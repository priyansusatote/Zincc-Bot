# Zincc

[Chat and streaming](docs/modules/workbench.md#reading-and-drafting-in-chat) · [Live reply preview](docs/design/chat-stream.png) · [Focus reader](docs/design/chat-focus.png)

[Open the local workbench](http://127.0.0.1:8080/workbench/) · [Desktop preview](docs/design/workspace-home.png) · [Phone preview](docs/design/home-phone.png) · [Motion, sound and thread navigation](docs/modules/workbench.md#workspace-controls-and-feedback)

Try **[Chat](http://127.0.0.1:8080/workbench/)** with automatic app discovery enabled. Ask “What's the weather right now in Rajkot?”, “Which tools can you access?” or “Search the web for Typesense hybrid search”. After a weather answer, try “in Delhi” in the same chat to check another city. App requests can open a matched action or a multi-step review. Public queries can leave the device. [Routing, privacy and recovery](docs/modules/workbench.md#automatic-routing)

In **[Agent inbox](http://127.0.0.1:8080/workbench/) → Plan actions**, enter a goal such as “Find recent solar research and news, then draft a Slack update.” Review the plan, adjust destinations, and approve each prepared group of calls. Once queued, the approved group continues on the server. Reopen **Plan actions → Resume a plan** for results and dependent steps. **Private memory → Search by meaning** finds saved notes through the local embedding worker. [Guide](docs/modules/workbench.md#plan-actions) · [Synthetic example](docs/design/action-plan.png) · [Retrieval evaluation](docs/research/typesense.md)

Try **Agent inbox → Tool library** in the [local workbench](http://127.0.0.1:8080/workbench/). Ask “Find my pages in Notion” to inspect a proposed action, or enter `HACKERNEWS_GET_TOP_STORIES` for a public read. Review the arguments and destination before approving. **Find a tool → Browse apps** also works without model drafting. **Public web research** offers Context.dev web, scholarly, news, brand and company search. [Guide](docs/modules/workbench.md#tool-library) · [Synthetic preview](docs/design/tool-preview.png)

Open **Agent inbox** in the [workbench](http://127.0.0.1:8080/workbench/) to message a saved agent and follow its work. **Conversation** carries recent eligible turns. Open the history meter to compact the next message, choose **Auto team** for independent reviews or use **Connected apps** to read updates. Expand **Activity** to inspect the run. **Pass to** prepares an editable draft for another agent. Check the recipient, route and draft before sending. [Inbox guide](docs/modules/workbench.md#agent-inbox) · [Desktop](docs/design/agent-inbox.png) · [Phone](docs/design/agent-inbox-phone.png)

Open the [local workbench](http://127.0.0.1:8080/workbench/) to start a task, see which agent runs are active, or open a decision waiting for you. Collapse the sidebar for more writing space. [Desktop preview](docs/design/workspace-home.png) · [Phone preview](docs/design/home-phone.png)

Ask about open GitHub issues and expand **Tool activity** to see which operations handled the request. Open **Agents and runs → Run activity** to inspect a particular job or pending approval. In **Connections and routines**, searching for an action such as “channel” finds its supported app. [Tool conversation](docs/design/tool-call.png) · [Run reader](docs/design/run-reader.png) · [App library](docs/design/app-library.png)

Open **Set up a morning agent** in a new chat. Choose accounts and a review model, then preview recent work before confirming a daily schedule. Use **Run now** to see a fresh result. Replies are editable drafts for manual delivery. [Reader permissions and limits](docs/modules/workbench.md#morning-agent)

**OpenRouter · Auto (free)** selects `openrouter/free` when the OpenRouter profile is enabled. Its compatible model can change on every request. [Model gateway](docs/modules/model-gateway.md)

Reopen a saved conversation to continue on its last model route. The composer identifies the destination before you send. If the old route is missing, choose a replacement while keeping your draft. [How chat model selection works](docs/learning-notes/076-chat-route-continuity.md)

In chat, select a model, leave **Find apps automatically** enabled and ask **show my open issues**. Follow up with **only mine?** to filter the connected repository by a GitHub username. Assistant replies display headings, tables, lists and copyable code as they arrive. [Chat guide](docs/modules/workbench.md)

Use Zincc to keep up with work across accounts. Open **Brief my workspace**, read recent inbox subjects, calendar titles and Slack updates, then choose **Make this daily**. The schedule keeps the accounts you reviewed. Open its latest result from home, or use **Delegate follow-up** on an individual preview item to prepare an agent task. [Daily briefing walkthrough](docs/learning-notes/074-daily-briefings.md)

In **New conversation → Brief my workspace**, select Gmail, Google Calendar and Slack accounts for one recent-activity briefing. This works without a model key when fresh synced accounts are available. To hand a draft to a saved agent, type the task in chat, choose **Delegate task**, review the goal, and follow **Open this run** after starting. [Workbench guide](docs/modules/workbench.md#chat-to-action)

Open **New conversation** for the redesigned workspace. Start with a message or choose an available agent, research or document tool. **Connections and routines** has separate Apps, Routines and Receipts views. [Desktop and phone walkthrough](docs/learning-notes/071-workbench-redesign.md)

In chat, code examples appear in labeled blocks as the reply arrives. In **Workflow packs → Draft fields from a brief**, check how many values reached the form and review them before saving. [How Zincc handles model replies](docs/learning-notes/070-model-output.md)

Open **Workflow packs** in the [local workbench](http://127.0.0.1:8080/workbench/) to reconcile an expense, reserve a workspace slot, prepare a sourced reply or try a paper-order scenario. [Supported actions, receipts and provider setup](docs/phases/p15-workflow-packs.md)

Ask a question about a saved PDF dashboard in the [local workbench](http://127.0.0.1:8080/workbench/). Open **Documents & dashboards**, select the dashboard, and choose **Ask about this dashboard**. Try “What amount am I looking at after filtering?” or “Which page backs this figure?” [How dashboard questions work](docs/modules/private-knowledge.md)

Install the [local workbench](http://127.0.0.1:8080/workbench/) from Edge, pair a Windows runner to draw in Paint, or import selected browser text into a reviewed draft. [P13 setup and device coverage](docs/phases/p13-device-clients.md)

In **Connections and routines**, choose Gmail, Google Calendar, Slack or GitHub to see the actions Zincc supports and connect an account. GitHub offers issue listing and approved issue creation through Composio. [Connector coverage](docs/learning-notes/064-connector-picker.md)

The P12 self-hosted release includes a disconnected workbench, local sign-in and workspace administration. Local CPU chat is optional. [Install and operate](docs/modules/p12-operator-guide.md) · [Release results](docs/phases/p12-release.md) · [CPU model measurements](docs/research/p12-local-model.md)

Open the [local workbench](http://127.0.0.1:8080/workbench/) and press **Ctrl K** to find Creative Studio or an existing conversation. Studio shows unsaved edits and approved revisions. The agent workspace groups pending decisions and links them to their runs. [P11 walkthrough and screenshots](docs/phases/p11-workbench.md)

**Creative Studio** in the signed-in workbench creates versioned documents, graphics and short scenes. Start with a brief or a sample, revise the source and export it. [Studio user guide](docs/modules/creative-studio.md)

In ordinary chat, choose a model and ask “show my open issuess” or “what’s in my inbox?” Zincc discovers eligible GitHub, Gmail, Calendar and Slack connections. It asks which account to read when several match. Creating a GitHub issue requires reviewing and approving its title, repository and body. [Workbench setup and examples](docs/modules/workbench.md#read-a-connected-account)

Open the [local workbench](http://127.0.0.1:8080/workbench/) for chat, recent conversations and dedicated agent, research and automation views. [Screens and navigation](docs/modules/workbench.md)

In **Chat → Connected apps**, select an account and ask for its latest items. The chosen model interprets your request. Zincc retrieves up to three synced entries and shows their source and sync time. [Try it](docs/modules/workbench.md#read-a-connected-account) · [What works across the workbench](docs/research/2026-11-27-live-capability-audit.md)

Open **Agents and runs → Needs you** for outstanding decisions across your agents. **Connected engines** shows which account and model the next engine run will use. **Customer runners** explains the device grants and recovery steps for folder counts and browser reviews. [Workbench instructions](docs/modules/phase-nine-builder.md#decisions-and-device-recovery)

In **Agents and runs**, choose a framework, compare agent versions, restore an earlier definition or run a task on your paired computer. A Windows Antigravity session completed a live Gemini Flash task through the workbench. [P9 walkthrough and provider qualification](docs/modules/phase-nine-builder.md)

The local workbench supports parallel agent reviews, local text checks, editable private memory and source-linked recall. Open **Agents and runs** to try them. [P7 walkthrough and evaluation](docs/modules/phase-seven-agents.md).

To try Numes with your own inference key, enable the `numes-free` profile and choose **numes-glm-flash-free** or **numes-ultra-free** in the model picker. [Model setup](docs/modules/model-gateway.md#numes-free-routes)

**Phase 5 adds Connections and routines.** Combine selected Gmail, Slack and Calendar sources into a private briefing, schedule a dashboard refresh, inspect its receipt and pause future runs. Real Gmail first sync shows its saved-item count while paging. Sample accounts work on localhost. Real accounts require provider consent. [Try Phase 5 or configure OAuth](docs/modules/phase-five-integrations.md)

**Phase 4 is implemented.** Upload a private PDF, find cited passages with local embeddings, and turn a ruled table into a filterable dashboard and CSV. [Run and use the document workbench](docs/modules/private-knowledge.md)

**Phase 3 is implemented.** In the signed-in workbench, open **Agents and runs** to create or version an agent, run it, review an exact proposed task, and inspect its provider receipt. The local qualification uses a persistent task sandbox. [Agent setup and limits](docs/modules/phase-three-agents.md)

**Phase 2 is implemented.** The workbench offers model-route presets, private conversations and public search with cited passages. Local-only deployments exclude cloud inference and public search. The evaluation suite and usage report cover the first working components. [Model settings](docs/modules/model-gateway.md) · [Search sources](docs/modules/public-research.md) · [Evaluation and costs](docs/modules/phase-two-evaluation.md)

**P2.2 adds private workspace conversations.** Choose a model route, send follow-ups, and reopen the saved transcript. The workbench catches up from the last event it received. [Run conversations](docs/modules/conversations.md).

Zincc is building a model-independent platform for persistent AI agents, daily automation, research, document analytics, live voice actions, and code-generated scenes.

**P2.1 adds the internal model gateway.** Java callers can request text, validated JSON or streamed text according to each route’s capabilities. The gateway supports OpenAI, Anthropic, Ollama and OpenRouter. An opt-in profile configures two free OpenRouter text routes. [Configure a model and run the smoke test](docs/modules/model-gateway.md).

The browser workbench supports sign-in, workspace selection, membership details, account switching and sign-out. [Build and open the workbench](docs/modules/workbench.md) · [Configure OIDC](docs/modules/browser-sessions.md) · [PostgreSQL setup](docs/modules/workspace-membership.md).

## Run the foundation

Set `JAVA_HOME` to a Temurin 25.0.5+8 JDK. Run these commands in PowerShell from the repository root. The wrapper downloads Maven on first use, and Maven caches build dependencies locally.

```powershell
.\mvnw.cmd verify
& "$env:JAVA_HOME/bin/java.exe" -jar target/zincc-control-plane-0.1.0-SNAPSHOT.jar
```

In a second terminal, run `curl.exe -fsS http://127.0.0.1:8080/actuator/health`. Expect `{"status":"UP"}`. Stop the service with Ctrl+C. On Unix, use `sh mvnw verify` and `"$JAVA_HOME/bin/java" -jar target/zincc-control-plane-0.1.0-SNAPSHOT.jar`. Windows x64 is the verified environment. Apply the Java formatter with the wrapper goal `spring-javaformat:apply`.

## Project documents

| Document | Purpose |
| --- | --- |
| [Final plan review](docs/PLAN-REVIEW.md) | Changes, architectural decisions, concerns and approval boundary |
| [Project plan](docs/PLAN.md) | Product capabilities, priorities, use cases, and delivery strategy |
| [Action scope and connectors](docs/product-scope-and-connectors.md) | Requested flagship workflows, named connector waves, and expanded scope |
| [Engineering learning roadmap](docs/learning-roadmap.md) | System design, advanced RAG, agents, evaluation, inference/KV cache, graphs and fine-tuning labs |
| [Architecture](ARCHITECTURE.md) | System boundaries, data, APIs, execution, and operational design |
| [Deployment and operations](docs/modules/deployment-and-operations.md) | Hosted/hybrid/offline profiles, capacity, failure handling, recovery and cost |
| [Agent UI contract](docs/modules/agent-ui-contract.md) | AG-UI mapping, event durability, state patches and approvals |
| [Platform research](docs/research/platforms.md) | Grok Bot, Dots, Muse, OpenClaw, OpenBot, and Perplexity |
| [Reference review](docs/research/references.md) | Every supplied reference, findings, proposed use, and review limits |
| [Deeper source findings](docs/research/2026-11-16-architecture-follow-up.md) | OpenBot, Timon, Rakazo, OpenMausBot, Kiri and AG-UI evidence/limits |
| [Technology baseline](docs/technology-baseline.md) | Observed releases, proposed versions, and compatibility gates |
| [Implementation roadmap](docs/phases/roadmap.md) | Small tasks, dependencies, acceptance tests, and learning topics |
| [Runtime design](docs/modules/agent-runtime.md) | Harness, routing, parallel agents, memory, and caching |
| [Private document workbench](docs/modules/private-knowledge.md) | Active upload, OCR, retrieval and dashboard scope |
| [Document intelligence](docs/modules/knowledge-and-analytics.md) | PDF parsing, RAG, numerical analysis, and dashboards |
| [Execution security](docs/modules/security-and-sandboxes.md) | Hosted sandboxes, users' Docker/VMs, credentials, and approvals |
| [Live actions and integrations](docs/modules/live-and-connectors.md) | Voice, connectors, MCP, plugins, and automations |
| [Scene Studio](docs/modules/scene-studio.md) | Prompt/HTML to interactive worlds, visual critique and rendered video |
| [Architecture decisions](docs/architecture-decisions/README.md) | Proposed decisions and alternatives |
| [Status](docs/status.md) | Completed, pending, and blocked work |
| [Learning journal](docs/learning-notes/000-planning.md) | First technical report; future reports use relevant A–L prompts |
| [Agent instructions](AGENTS.md) | Mandatory development and teaching protocol |

The two Maven launcher scripts come from the Apache Maven Wrapper 3.3.4 only-script distribution. Their [license](.mvn/wrapper/LICENSE) and [notice](.mvn/wrapper/NOTICE) accompany them. The product license decision remains open.

The workbench includes Gmail, Slack, Google Calendar and customer runners. Pair a local runner to count files in a selected directory or review an offline browser draft. The Docker Cloud lifecycle benchmark passed. Public multi-tenant execution remains gated. [P6 setup](docs/modules/phase-six-runners.md).
