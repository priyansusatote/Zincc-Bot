# 078 · A stable route can select a different model each time

**Studied and experimentally evaluated** — provider routing and inference reliability.

The chat picker saves `openrouter-free`. Spring resolves this ID to the OpenRouter provider and `openrouter/free`. The [provider](https://openrouter.ai/openrouter/free) chooses a compatible free model at random. Pinning the route preserves that policy. It cannot guarantee a particular model or response quality.

A live signed-in chat produced the requested synthetic reply. Morning reviews also require valid JSON with unique evidence indices. Two initial attempts on the same route produced no usable review. This is why Zincc keeps the original summaries available, labels model failures and leaves retries under the user's control. A chat smoke test alone says little about structured task reliability.

**Exercise** — compare valid review rates and median latency on a fixed set of synthetic inputs before changing a default route. Count invalid replies and timeouts in the denominator.
