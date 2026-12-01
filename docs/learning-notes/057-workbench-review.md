# Make the decision match the saved state

**Implemented — human review, revision state and concurrency.** Editing a Studio source or staging an unapplied layer change marks the draft dirty. The UI explains why export needs a saved revision. Draft changes block approval and publication until saved. The browser asks before deliberate navigation discards the edits. An authentication refresh can still clear transient workspace state. Save important changes before switching away from the browser.

Agent activity uses the server’s run state to choose the label and permitted next operation. Receipt verification is the available recovery path for an uncertain task write. The approval still carries the displayed digest to Spring. Poll responses are numbered so a late, older response cannot overwrite a more recent display. [Run activity](../../frontend/src/Agents.tsx)

**Verified.** One real private Studio revision was saved, approved and downloaded. Browser fixtures checked the separate waiting → uncertain → reconciled journey and the distinction between keeping one or all team reviews. These exercises verify behavior. Human task comprehension remains to be observed. [P11 walkthrough](../phases/p11-workbench.md)
