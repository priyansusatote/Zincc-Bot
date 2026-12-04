# Workflow packs, reservations and provider receipts

**Execution flow.** A brief or source-backed form becomes a private case. Recording the case makes the reviewed fields immutable. Depending on the pack, the user can export it, reserve a local slot, dispatch to a configured provider or record their own external confirmation. Each result has a distinct label.

**Why the transaction boundary matters.** Two members can request the same last slot. The booking service locks the shared offer while the case service updates the private receipt in the same transaction. A second cancellation sees the existing cancelled state, so it cannot add another slot. A database transaction cannot undo email already accepted by a mail server. For that path the service commits a dispatch claim first, then compares the independently retrieved provider record with the approved action.

**What the AI contributes.** The draft extractor proposes fields and drops values absent from the brief. A verbatim value may still belong in the wrong field. The reviewer sees the proposed fields before preparation. A decimal reconciliation, currency check, booking limit or grant check always runs in Spring.

**Walkthrough.** [WorkflowApi](../../src/main/java/io/zincc/integrations/WorkflowApi.java) owns the case transitions. [WorkflowBookings](../../src/main/java/io/zincc/integrations/WorkflowBookings.java) checks capacity, expiry, price and itinerary. [WorkflowProviders](../../src/main/java/io/zincc/integrations/WorkflowProviders.java) checks provider receipts. The [transaction tests](../../src/test/java/io/zincc/integrations/WorkflowApiTest.java) exercise double approval, duplicate receipts, concurrent reservations, cancellation and owner isolation.

**Exercise.** Reserve the last slot using two different workspace members. Inspect each private receipt and the shared remaining capacity. Explain why each member needs a private case, even though both operations lock the same offer.

**Qualification.** The release build passed 321 backend tests with 13 skipped. All 25 Edge regressions passed. Separate opt-in runs exercised a real CalDAV server, CRM outreach, a support reply and an ATS note. The signed-in browser probe additionally exercised every local workflow area. Hosted Stripe and Alpaca accounts still need qualification.

[Qualification and remaining scope](../phases/p15-workflow-packs.md)
