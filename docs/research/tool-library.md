# Tool routing and agent review · 12 December 2026

This review informed the local workbench. It covers public project interfaces, design ideas and live probes. No upstream source was copied, no marketplace plugins were installed and no ranking by GitHub stars was inferred.

| Reference | What changed in Zincc | Boundary |
| --- | --- | --- |
| [Composio](https://composio.dev/), [open-source SDK](https://github.com/ComposioHQ/composio), [session search](https://docs.composio.dev/reference/api-reference/tool-router/postToolRouterSessionBySessionIdSearch) | Per-app sessions, ranked discovery, dedicated account consent and explicit calls from Java | No unrestricted proxy, code workbench or automatic project-wide access |
| [Tool metadata](https://docs.composio.dev/reference/api-reference/tools/getTools) and [schema lookup](https://docs.composio.dev/reference/api-reference/tools/getToolsByToolSlug) | Align discovery and execution on v3.1. A public top-stories call completed after v3 exposed an incompatible action. | A live v3.1 query reported 132,662 metadata records. This can change and includes entries that may require extra permissions or unsupported inputs. |
| [Advanced tool use](https://www.anthropic.com/research/advanced-tool-use) | Defer loading full schemas. Rank at most six visible candidates and draft from the selected schema. | No execution of generated scripts. Prompt size alone cannot predict search or model latency. |
| [Context.dev MCP](https://docs.context.dev/install-mcp.md) and [MCP lifecycle](https://modelcontextprotocol.io/specification/latest/basic/lifecycle) | Discover five research schemas on demand. Check negotiated version, JSON-RPC ID and tool errors. | Only the protocol negotiated in the live test is supported. We excluded project usage from research to avoid leaking account metadata. |
| [Hermes Agent](https://github.com/NousResearch/hermes-agent) and [OpenMausBot](https://github.com/milind-soni/OpenMausBot) | Bring persistent notes and tool access into each agent conversation. Assign complementary independent reviews. | Manual memory inclusion and explicit per-action approval remain. No self-installed skills or delegated credentials. |
| [Demystifying evals](https://www.anthropic.com/research/demystifying-evals-for-ai-agents) | Combine deterministic workflow checks with an optional model judgment that has to quote the answer. | No calibrated benchmark or guaranteed factuality. |

## Practical checks

- For a common exact action, use a known slug and inspect the single schema. For a natural-language task, verify app and destination before consulting related actions.
- Check that a declined or abandoned preview produces no dispatch. A missing receipt after submission requires reconciliation in the destination.
- Compare manual form entry with model drafting on a new toolkit. Log only timing and outcome categories in experiments. Never use secrets or private responses as test fixtures.
