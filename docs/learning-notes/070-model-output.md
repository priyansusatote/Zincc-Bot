# From model replies to reviewable drafts

**Coverage.** Implemented structured output validation, agent proposal handling and conversation replay recovery. Evaluated locally with deterministic model fixtures, PostgreSQL-backed agent tests and Edge.

**Follow one reply.** Suppose a model puts a GitHub issue proposal in a JSON code block. `ModelGateway.draftObject` makes one call, checks the finish reason and size, and decodes the entire reply using `ModelOutput`. The GitHub planner then checks the action, title and body. A second object or a repeated key makes the reply ambiguous and ends the request. The endpoint that owns a write still checks the account, permission and approval before dispatch.

**Why parse in Spring?** A model can return valid JSON with an inappropriate value. For example, a workflow might extract “tomorrow” verbatim even though a date input requires a calendar date. Spring checks the field and its source. The browser checks whether the control accepted the value and keeps the user's previous date when that fails. Even a verbatim match cannot prove that the model assigned a value to the right field. The user reviews the result.

**How chat differs.** Chat preserves the answer as text. React displays fenced examples as code, including partial examples during generation. If a replay event is incomplete, malformed or out of sequence, the browser reloads the saved snapshot. Recovery reads the conversation and incurs no second generation.

**Verification.** Regression cases cover CRLF and uppercase JSON fences, nested duplicate keys, appended commentary, multiple objects, field types, and an agent proposal that still needs approval. Browser tests exercise multiline events, a damaged replay frame, inert HTML in a code example, an invalid date and timeout feedback.

**Exercise.** Try a single valid workflow field followed by a second JSON object. Trace where the gateway rejects the reply. Then move the same text into an ordinary chat code example and trace why the browser can display it safely.

**Local results, 4 December 2026.** Maven verified 333 passing tests and skipped 13 optional tests. A separate offline Docker run exercised ADK, LangGraph and Pydantic AI. All three turned the fenced synthetic proposal into a pending approval and recovered after worker replacement. Edge passed all 27 workbench regressions. A signed-in request to the configured TokenRouter free route extracted the date 2027-05-11 from a synthetic household brief and filled the date control. The check stopped before saving the case. This single live result establishes connectivity and behavior for that example. Model accuracy across providers needs a labeled evaluation set.
