# Which model receives the next message?

**Implemented and locally evaluated** — conversation state, route resolution and retry identity.

A single workspace selection could carry a model from a new draft into an unrelated saved chat. In `Conversations.tsx`, each reopened thread now takes its initial route from the last turn in its opening snapshot. The picker checks the current directory, groups presets and configured routes, and shows the effective destination. If the previous route is missing, sending waits for an explicit choice. A retry reuses the original command.

The opening snapshot establishes the initial selection once. Later replay events can update the transcript without switching the destination under a draft. A saved turn already records its route, so this design avoids a second preference store. Unsent overrides expire on leaving that thread. A route name can resolve to different infrastructure after administrator changes.

**Reference review, December 8.** OpenMausBot distinguishes a thread override from an inherited bot default. Hermes tests restoration of non-secret session overrides after a restart. Zincc uses the existing turn record for ordinary chat. These were design references and the implementation is original. [OpenMausBot thread selection](https://github.com/milind-soni/OpenMausBot/blob/551b3a887f8fca2b2302af36e27132512177d92e/shared/thread-model.ts) · [Hermes session persistence test](https://github.com/NousResearch/hermes-agent/blob/4da9081ca72c55b8ec3d1611f8c900427ddd3946/tests/gateway/test_session_model_override_persistence.py)

**Verification.** The browser regression inspected outgoing turn requests, exercised a retired route and reopened a chat after reload. All 36 browser tests passed. The signed-in localhost check switched between an existing chat and a new draft without sending a message. The production frontend build and Spring packaging passed.
