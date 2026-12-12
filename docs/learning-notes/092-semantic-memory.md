# 092 · Hybrid private memory

**Implemented and locally evaluated** · Embeddings, cosine similarity, lexical scoring, isolation and stale reads.

AgentMemory.related reads a caller-scoped snapshot, releases the transaction and sends the query, topics and facts to a network-disabled worker. It checks the snapshot again after inference. Holding a database connection while Docker starts would waste capacity. The recheck avoids returning an edited or deleted note.

KnowledgeWorker checks 384 finite, approximately unit-length values per vector. For normalized vectors a dot product gives cosine similarity. We retain a lexical hit or cosine of at least 0.32 and add a bounded keyword bonus. These are initial heuristics. The [six-query comparison](../research/typesense.md) improved top-one retrieval for paraphrases. A cold worker adds noticeable latency. Search remains explicit, and keyword fallback is labeled.
