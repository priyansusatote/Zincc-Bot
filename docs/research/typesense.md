# Typesense evaluation · 12 December 2026

**Decision** · Defer installing Typesense. No Typesense server, code or client was added. This is a design review of the [repository](https://github.com/typesense/typesense) and public interfaces, plus a local baseline for Zincc. It is not a head-to-head speed comparison.

[Vector search](https://typesense.org/docs/30.2/api/vector-search.html) supports hybrid ranking with rank fusion. [Scoped keys](https://typesense.org/docs/30.2/api/api-keys.html) can embed access filters. Pinned and curated results require extra care with filtering. These capabilities are promising for a large app directory, typo-tolerant workspace search or searching across many document collections. The server repository lists GPL-3.0. Review packaging and licenses before redistribution.

For now Composio owns current tool ranking. Its metadata can change between releases. Private notes have a 64-row limit and existing PostgreSQL row policies. Replicating the notes would add deletion lag, reindexing on embedding changes and a second authorization boundary. For one note search the current algorithm computes at most 24,576 scalar products inside the dot sums after embedding. Container startup and inference still cost time.

## Installed baseline

A signed-in test added four temporary private notes linked to an existing synthetic run and deleted them afterward. The notes were about a mechanic fixing a car, an accounting report due Friday, a hotel booking near the beach and pending release pull requests. The test compared the existing keyword endpoint and the new local hybrid endpoint using the expected note ID at rank one. No private responses were retained.

| Query | Keyword first hit correct | Hybrid first hit correct | Hybrid request ms |
| --- | --- | --- | ---: |
| repair my automobile | No | Yes | 1746 |
| financial statement deadline | No | Yes | 1712 |
| reserve accommodation by the sea | No | Yes | 1324 |
| pending pull requests | Yes | Yes | 1086 |
| car mechanic | Yes | Yes | 1011 |
| accounting | Yes | Yes | 1134 |

Hybrid top-one accuracy was 6/6 versus 3/6 on this small English set. Median hybrid time was 1,229 ms including the Docker launch and HTTP request. This sample cannot predict multilingual quality or larger workloads. The worker test also checks an unseen automobile paraphrase against a distractor.

## Revisit criteria

Measure the search workload separately from embedding latency. Evaluate a dedicated index if cross-document filtering, fuzzy search or high concurrency becomes a bottleneck. Compare relevance, p95 latency, RAM and deletion propagation against PostgreSQL using synthetic multi-tenant data. Require zero cross-user results, including highlights, counts, pinned hits and stale records. Keep the database as the authority for rechecking each result.
