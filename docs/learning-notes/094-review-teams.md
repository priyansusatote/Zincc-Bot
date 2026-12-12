# 094 · Three independent reviewers

**Implemented and locally evaluated** · Fan-out, join barriers, role separation and bounded inference.

AgentTeams selects up to three eligible agents. AgentEngine assigns proposal, challenge and validation work when three are available. The leader waits for completed children and checks their grants before synthesis. Each child consumes quota. Four calls can cost more and wait longer than one answer.

AgentHarnessTest asserts that the lead waits, the third reviewer receives the validation instruction and three reviews lead to one synthesis. The test verifies coordination. It cannot establish that adding a third opinion improves answer quality.
