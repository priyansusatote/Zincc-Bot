# 0032 · Pinned conversation history and bounded review teams

Adopted for the local workbench on 12 December 2026. Spring Boot 4.1.2, Java 25, PostgreSQL migration V23 and the existing Temporal worker. No additional dependencies.

## Problem

A durable run can retry hours after the user submits a message. Reconstructing context then could include later replies. Giving a reviewer every prior message would also expand the scope of disclosure. A single final status cannot explain how reviewers or tool calls progressed.

## Decision

Use separate, explicit input modes. Conversation history is selected under caller row security and pinned on admission, alongside the immutable agent version. Serialize admissions for that caller and agent, reject overlapping queued or running conversation turns, and reuse the request UUID on uncertain delivery. Older standalone tasks, team reviews, tool observations, receipts and saved notes stay outside the window. A fresh admission establishes a new boundary even if its model call later fails.

Keep task planning for agents with tools. Native conversation agents with no available task grants receive typed user and assistant messages. Automatic teams use the current goal only. One or two same-route owner-created reviewers receive independent, tool-free assignments. The lead checks access and attempt limits, synthesizes outside the transaction and commits under a step fence. The existing manual review path remains available. Each participant consumes a run admission.

Track transitions with an append-only event table. Application events identify model and tool stages. An authorized server-sent event stream sends ordered snapshots for the run and its children. Replacing a snapshot handles concurrent child transactions whose sequence allocation and commit order differ. Account reads through app discovery remain direct user requests with transient activity cards.

## Consequences and alternatives

- A character budget works across providers. It measures serialized UTF-16 history units, excluding the current question, instructions and tools. It cannot predict exact model token use. Deterministic recency pruning can drop an earlier constraint. A model summary adds latency, error risk and a second disclosure path.
- History copies increase storage. Starting fresh changes future context and leaves earlier records intact. A retention policy must cover both the original runs and their pinned history.
- A bounded team limits cost and prevents recursive delegation. Lexical ranking cannot certify expertise. Same-route reviewers can share biases. Disagreement may be lost in synthesis. Use manual review when the user must choose.
- Each open stream checks membership and PostgreSQL approximately every 400 ms for up to 16 seconds. The application admits 16 concurrent streams per process. This is a local deployment choice. Larger deployments need fan-out, per-tenant fairness and load measurements. The ledger remains readable after a dropped stream.
- Arbitrary Composio tool exposure would make model output determine the available authority. The broker limits execution to named operations on the configured repository.

## Verification and research

AgentHarnessTest covers idempotency, actor isolation, context clipping, team lineage and tool-free chat. GithubIssueApiTest checks repository binding. The browser suite exercises the meter, timeline, execution checks and connected app results. The [status record](../status.md) separates live evidence from fixtures.

Design references include [Anthropic on context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents), [agent evaluations](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents), [Composio session scope](https://docs.composio.dev/reference/api-reference/tool-router) and [toolkit identifiers](https://docs.composio.dev/docs/toolkits). Ideas only. No upstream source copied.
