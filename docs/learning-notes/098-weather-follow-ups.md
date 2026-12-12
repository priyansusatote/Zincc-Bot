# 098 · Why the model remembered Pune while the router forgot

**Implemented and locally evaluated** — conversational routing, minimal context and optimistic concurrency.

The text model had the previous exchange. The earlier routing decision only saw “in delhi” and skipped the weather client. Adding more tokens to the answer model would leave that decision unchanged.

Chat now passes one optional weather hint to discovery. The server independently checks the prior turn returned by ConversationStore.reserve under the conversation revision lock. CurrentWeather extracts the new location and makes a fresh lookup. The actual message remains unchanged in history. Older readings never substitute for current data.

Tests cover an interrupted predecessor, a new topic, several location phrasings, language and formatting requests, and a reopened thread. A new thread has no hint. Switching off automatic discovery keeps the turn text-only.

**Limit** — this is a bounded city follow-up in Chat. Arbitrary changes of intent and forecast questions still use the broader routing path.
