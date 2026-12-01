# Showing the actions a connected app can perform

**Implemented and browser-tested.** In Connections and routines the user chooses among four apps. Each choice describes the available action before asking for an account. Native reader accounts open their own grant form. GitHub opens its Composio consent flow and identifies issue creation as an approval-required write. Switching apps clears a previous sample-account selection.

**What the vendor key buys us.** Composio can supply many toolkits. Zincc's broker currently enables GitHub and exactly two tool IDs per session. The API key, a linked account, the session's tool allowlist and approval of a particular write are four separate checks. Gmail, Google Calendar and Slack currently use native OAuth readers.

A broader catalog would need a backend list of supported toolkits, per-member account selection, scope and action discovery, result presentation, and approval/receipt handling for each write category. A UI listing every vendor tool would promise capabilities that the dispatcher cannot yet deliver. [Composio toolkit semantics](https://docs.composio.dev/docs/toolkits) · [Existing broker](../../src/main/java/io/zincc/integrations/GithubBroker.java)
