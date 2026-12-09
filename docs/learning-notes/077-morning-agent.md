# 077 · A daily review that can outlive its chat

**Implemented and exercised** — durable execution, authorization, output validation and human review.

A schedule stores identifiers for approved sources and a model route. On each run, `MorningAgent.runScheduled` claims a queued row, reads fresh summaries, then leaves the database transaction before calling remote services. A slow provider therefore cannot hold a database lock for the duration of inference.

A lease answers “who can try now?” The claim UUID answers “whose result can still be saved?” If a worker stalls and another takes over, the first worker’s claim no longer matches. A retry might cost another model request, but the old worker cannot overwrite the newer review.

The model proposes indices, reasons and draft text. `MorningAgent.parse` rejects repeated or unknown indices and extra action fields. Source titles and links come from the connector. A valid index still cannot prove the model understood urgency, so the UI keeps the evidence visible and delivery manual.

PostgreSQL tests covered replay, access loss and reader upgrades. Edge tested the chat flow against controlled responses, including a queued run becoming complete. Live provider checks are recorded in [status](../status.md).
