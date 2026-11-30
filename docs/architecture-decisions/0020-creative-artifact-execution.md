# 0020 · Creative source, rendering and publication

Accepted for the local P10 profiles on 29 November 2026.

**Problem.** A design has several outputs and two kinds of risk. A model may change the meaning of a brief, and a renderer may execute material supplied by a stranger. A retry or a second editor must also preserve the revision a user reviewed.

**Decision.** Store a bounded, declarative source per private project revision. Spring binds each revision to the signed-in workspace member. Generation proposes edits. Saving, approving and publishing are separate operations. An approved revision can be published as an immutable workspace page and withdrawn. The browser renders known shapes from data; its import adapter reconstructs supported elements. The workbench never mounts the imported document. Deploying unrestricted source execution still requires P6 isolation qualification.

**Execution.** Use the existing Temporal service with a media task queue for the CPU animation profile. Render identity includes the member, project, immutable revision and renderer version. A fencing token prevents a cancelled or superseded attempt from publishing bytes. Foreground browser exports run on the selected device. The locally configured image adapter has its own two-request limit and explicit cancellation.

**Alternatives and consequences.** Arbitrary HTML would support a broader variety of sites immediately, at the cost of a privileged code-execution surface. A single mutable source would make prior approvals ambiguous. A browser-only design would lose unfinished exports on a tab close. The selected design supports background CPU animation and reproducible private revisions. The native file formats and GPU/browser profiles still require individual qualification. The interactive storyboard and procedural block view cover specific creative tasks. They are not evidence of unrestricted web application hosting or GPU isolation.
