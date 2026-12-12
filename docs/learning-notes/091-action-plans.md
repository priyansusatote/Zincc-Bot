# 091 · Planning across apps

**Implemented and locally evaluated** · Planning, dependency boundaries, human approval, idempotency and partial failure.

Follow ToolDesk.steps into ActionPlan.tsx. The model proposes tasks. The client resolves tools and obtains individual preview tickets. One review can approve a group, then the client sends those exact calls in sequence. A dependent action pauses before preparation. An edited excerpt goes only to the drafting route, and the next inputs still require review.

Two public calls completed in the installed workbench. Browser tests check a paused handoff and a lost provider response. The durable record is each call's ticket. On interruption, earlier completed work stays completed. A submitted call without a receipt may have succeeded remotely. Replaying the entire group can duplicate real effects.
