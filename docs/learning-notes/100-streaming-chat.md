# 100 · Streaming Chat and draft isolation

**Implemented and evaluated locally** · Capability discovery, event replay, rendering cadence, form state and reading position.

## One turn has three independent states

1. **Delivery.** `Conversations.tsx` captures the original command and ID when posting. The user can draft a follow-up while waiting. The separate draft never replaces the payload for an uncertain retry. The temporary question disappears when the saved turn arrives.
2. **Server progress.** `ConversationApi.java` advertises streaming route IDs from the configured gateway. The send request can remain open during inference. Chat reads finite event batches by revision. It checks again after 220 ms during active delivery, backs off to 800 ms after quiet reads, and uses 1.2 seconds for an acknowledged whole-reply request without tool assistance. Idle existing chats use two seconds. Faster reads cost more HTTP and database work.
3. **Presentation.** `AnswerText.tsx` spaces small, plain-text additions across at most five word groups, 32 ms apart. It skips pacing for reduced motion, large changes and structured fragments. The terminal response replaces any pending animation immediately. The reader reuses the safe Markdown renderer. A resize observer keeps the end in view only while following.

## Evidence

The installed free OpenRouter route returned ten delta events. The browser observed seventeen distinct intermediate answer lengths, including the short presentation steps. One prompt was posted and its follow-up draft remained unsent. The configured TokenRouter route returned its result as one block. Provider speed, chunk sizes and model choice can vary. These two runs are functional checks, not a latency benchmark.

Edge tests hold the submission open, feed recorded-style events, scroll away, finish with a table, and verify one delivery and an intact draft. A separate check exercises interrupted-message editing. Browser automation used synthetic data. The initial JavaScript measured 97.0 KiB compressed. Extended answer styles load on demand under a 2.5 KiB limit.

**Exercise** · Delay the final event in the browser fixture, then send a completion immediately after a delta. Verify the copied Markdown matches the final server text even if an animation was pending.
