# 086 · A model can choose an operation without choosing its authority

**Implemented and locally evaluated** · tool routing, identity binding and response validation.

A clear request like “recent commits” goes through `GithubReads` without inference. Otherwise `GithubIntentPlanner` validates the model’s proposed operation. `GithubIssueApi` resolves the caller’s connection and verifies it again before returning data. `GithubBroker` supplies the configured repository, tool slug and account. The model cannot supply a different destination.

A successful HTTP response still needs validation. A pull-request URL must point to this repository, and a commit link needs a 40-digit hexadecimal identifier. Only the commit subject is displayed. Tests reject mismatched repositories and resource types. The connected test repository returned empty lists for both new operations, so populated results were checked with fixtures.

The inbox uses the same discovery and approval flow as Chat. These account results are transient. Sending an account result to another model would require a separate disclosure decision.
