# 089 · Memory, complementary reviewers and answer assessment

**Implemented and locally evaluated** · Retrieval ranking, bounded team coordination, model judging and deterministic evidence checks.

AgentMemory normalizes text, removes common words and weights topic terms above fact terms. The inbox separately sorts the small private list on the device when opened. Inserting a fact prepares a one-off draft for inspection. A source link and a version keep corrections attributable. Vocabulary mismatch is still a limitation.

In AgentEngine two automatic reviewers get different assignments. One builds a case and the other challenges assumptions. Both see the goal independently. The lead joins their outputs. The harness test checks both assignments, synthesis and replay. This verifies the mechanism. Quality gains need a comparative task set.

An optional judge evaluates a completed answer against an editable criterion. The server requires a supported verdict and a verbatim quote. Tests reject invented evidence and a synthetic free-route call returned a grade. A real quote can still support a flawed conclusion. For calibration, compare verdicts with human ratings on both strong and intentionally misleading answers.
