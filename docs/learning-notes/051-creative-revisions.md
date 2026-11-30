# Creative source, versions and sharing

**Implemented – optimistic concurrency, tenancy and approval.** A save identifies its base revision. Spring checks it inside a member-scoped transaction and inserts a fresh row. A retry with the same content and generation receipt can return the saved revision. A different edit based on a stale head receives a conflict. The receipt binds a generated draft to its provider and model. Manual edits can retain that provenance.

Publication is a separate action on a particular approved revision. A workspace member can open a published page while the author's private source remains inaccessible. A PostgreSQL test checks that the recipient cannot withdraw the author's publication and that a later edit does not change what the recipient sees. [Controller](../../src/main/java/io/zincc/knowledge/StudioApi.java) · [Database test](../../src/test/java/io/zincc/knowledge/StudioTest.java)
