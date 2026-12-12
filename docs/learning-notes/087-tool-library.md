# 087 · Finding and authorizing actions

**Implemented and locally evaluated** · Tool retrieval, schema-driven inputs, bounded caching, database isolation and replay protection.

Follow a task from AgentInbox through ToolDesk.tsx to ToolCatalog.search. A ranked shortlist keeps the agent prompt small. The server loads one schema. A five-minute, 128-entry cache holds schemas and unfiltered pages. User goals, rankings, grants and results never enter this cache. Exact slugs skip discovery. This is a context budget optimization. It makes no claim about provider latency.

ToolDesk.action hashes the selected schema, grant and validated inputs. Claiming a preview commits before network I/O. If a provider accepts a request but the response is lost, the ticket remains submitted. Replaying it cannot issue a second write. A preview alone only proves what the server presented. The authenticated caller still controls approval.

V25 adds a second claim on a completed ticket. An optional explanation uses the reviewed excerpt, even if the user edited it. The explanation is commentary and cannot prove what the original response contained. The browser test removes the original value before submission.

ToolDeskTest changes a grant, crosses users and simulates a lost reply. The browser test changes a drafted value and verifies only that reviewed value leaves the dialog. Try asking why a database rollback after sending a message would make automatic retries unsafe.
