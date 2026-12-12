# 0033 · Retrieve tools on demand and authorize exact calls

Adopted for the local workbench, 12 December 2026.

## Problem

The original read paths assume known schemas and grants, such as a single GitHub repository. Hand-authoring every action limits coverage. Passing the whole catalog to each model would crowd out conversation history. Tool availability also changes with API version, account and project.

## Decision

Keep the narrow paths for familiar tasks. Add a separate, explicit Tool library mode. A task goes to [Composio session search](https://docs.composio.dev/reference/api-reference/tool-router/postToolRouterSessionBySessionIdSearch). Return up to six distinct actions, primary before related. Exact uppercase slugs bypass ranking. Fetch the chosen [v3.1 schema](https://docs.composio.dev/reference/api-reference/tools/getToolsByToolSlug) on demand. The selected agent route may propose arguments for one action. The user can instead browse by app and enter arguments directly. Share only short-lived public catalog metadata across requests.

[Context.dev MCP](https://docs.context.dev/install-mcp.md) has a dedicated transport to a fixed origin. Discover the schema for a permitted research operation and execute through the same approval mechanism. Keep the project key and MCP session headers server-side. Local-only mode blocks both hosted transports.

Spring validates the selected operation and top-level fields. PostgreSQL V24 applies workspace and caller row policies. Record a preview digest covering the schema, tool, exact arguments and grant, with a five-minute expiry. Claim a matching ticket once in a short transaction, commit, call the provider, then verify the local grant again before recording completion. An interrupted call can remain submitted. Operators must check the destination before asking for a new ticket. Local disconnect deletes the router session. Provider-side OAuth revocation is a separate operation.

A separate optional inference call can explain an edited result excerpt with no tools or session history. V25 adds an atomic claim for one such attempt within 30 minutes of preview. The answer cannot certify the underlying receipt.

## Alternatives and consequences

Automatic execution from a general conversation could expose private context to a new provider and bypass review. Arbitrary MCP server URLs would introduce another credential and network trust boundary. We chose an explicit request per operation. Separate links incur new consent, while preserving the original repository scope. A one-time claim prevents local replay and cannot guarantee exactly-once delivery across a network. Provider-dependent schema constraints, async results, response size and permissions still determine which actions can complete. Budget and retention controls need deployment-level policy before shared hosting.

## Evidence

The old v3 catalog exposed a front-page action the v3.1 router refused. Checking [current tool metadata](https://docs.composio.dev/reference/api-reference/tools/getTools) identified the top-stories operation. Tests cover ranking, schema caching, local-only behavior, identity isolation, grant changes, lost responses and explicit browser approval. See [the verification record](../status.md).
