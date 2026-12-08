# From “issuess” to a readable answer

**Implemented and locally evaluated** — intent routing, scoped tool execution, untrusted model output and frontend delivery budgets.

An issue lookup used to depend on two model calls before the provider could read anything. Discovery and the GitHub planner now share a small recognizer for unambiguous reads. Whole-request matching matters. “Show my open issues” is a read. “Explain open issues” and “close my open issues” still need interpretation. Other phrasings continue through the selected model. Spring checks the connected account and repository before calling the provider.

“Only mine?” after a GitHub result carries the opaque target ID back to discovery. Spring checks it against the caller’s current catalog. Zincc asks for a GitHub username because its workspace identity and the repository owner can both differ from the assignee. A confirmed username becomes a repository-scoped provider filter. Issue lists cover the first page of up to 30 entries and omit pull requests. The clarification lasts for the current chat view.

**Rendering decision.** Marked splits model text into Markdown tokens. React creates the supported document elements, preserving list and table semantics for assistive technology. HTML is displayed as text. A remote image contributes its description, and a web link only opens on user interaction. The renderer loads with the first answer. Structured connector results have their own views and keep the provider’s issue links.

![A reply with a comparison table, numbered steps and a copyable command, using synthetic content](../design/assistant-reply.png)

**Verification.** The PostgreSQL-backed API test checks the distinction between an unfiltered read, a username clarification and a filtered read. Browser tests cover follow-up, narrow-screen layout, an unfinished code fence, stream recovery, unsafe links, inert HTML, image privacy, and copying the original code. Try “what are GitHub issues?” alongside “show my issues” to see where the language model still helps.

**Local result, December 8.** In the signed-in workbench, “issuess” and “show my open issue” both returned the expected link from the connected test repository. “Only mine?” requested a username, and the provider completed the filtered read. A Spanish paraphrase took the model-based path and returned the same issue link. The full Maven run passed 335 tests with 13 skipped. All 35 browser tests passed.
