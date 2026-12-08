# Route unambiguous GitHub reads without inference

Adopted in the local workbench on 8 December 2026.

A retry of the same open-issue lookup could produce different model decisions at discovery and at the repository planner. An unavailable model could also prevent a read the connector already knew how to execute.

Both entry points now use the same whole-request recognizer for common repository reads. Other requests retain model interpretation. A contextual follow-up can refer to a previous target ID, which the server resolves against the caller’s current catalog. The repository API remains responsible for account checks, filter arguments, draft admission and explicit write approval.

A model-only path supports more phrasing but adds two inference dependencies to a common read. An exclusively rule-based router would lose free-form and multilingual interpretation. Storing a global GitHub identity to resolve “me” would introduce an identity binding across accounts. This change asks the user for a username when needed and reuses the provider’s existing repository-issue tool.

The direct path reduces model traffic for a bounded set of requests. It still depends on Composio and GitHub. The username filter stays within the configured repository, and read results describe one page. Controller tests, a signed-in browser qualification script and browser regressions exercise these boundaries. [Learning note](../learning-notes/075-github-reads-and-replies.md)
