# P11 workbench qualification

**Batch scope, 1 December 2026.** The owner authorized all three P11 tasks for the current product. The browser UI, device packaging decision and automated checks are delivered. The live test runs against a local signed-in workspace. Independent participant feedback and a spoken assistive-technology walkthrough are outstanding.

| Task | Delivered | Evidence |
| --- | --- | --- |
| P11.1 | Light and dark surfaces, typography and spacing, original static companion, reduced motion, keyboard search of available tools and conversation titles, phone navigation | Desktop and phone screenshots with synthetic data. Keyboard test opens search, finds a tool and restores focus on Escape. [Visual system note](../learning-notes/056-workbench-visual-system.md) |
| P11.2 | Studio draft and revision indicators, preview jump, protection for unsaved edits during tool, account and workspace navigation, filtered run activity, named approval and uncertain-delivery states | The signed-in Studio journey saved, approved and exported a private synthetic SVG. The agent review and mobile device views opened through the same session. Edge fixtures exercised exact approval, lost provider response, reconciliation and team review. [Interaction note](../learning-notes/057-workbench-review.md) |
| P11.3 | Focus handling, native search dialog, browser accessibility-tree checks, selected contrast checks, on-demand tool loading, executable frontend budgets and web packaging decision | Edge exercised light/dark, 360 and 390 px viewports, reduced motion and keyboard use. The startup test confirmed Studio JavaScript was deferred. [Performance and accessibility note](../learning-notes/058-workbench-delivery.md) |

## Try the journeys

The December 4 redesign updates the launch screen, composer, agent activity navigation and connector views. [Current desktop and phone captures](../learning-notes/071-workbench-redesign.md)

Actual Edge captures from the synthetic workspace: [Desktop chat](../design/p11-chat-desktop.png) · [Studio editor](../design/p11-studio-desktop.png) · [Phone preview](../design/p11-studio-phone.png).

1. In Chat press **Ctrl K** or **Command K**, type **studio** and press Enter. Open the sample, edit the title and follow **Jump to preview**. Before saving, navigate away and decline the discard prompt. Save a revision to enable export.
2. In **Agents and runs**, open **Needs you** or choose **Needs review** under Run activity. A waiting run exposes its proposed task and destination. A run with uncertain delivery offers receipt verification. An empty queue is a valid outcome.
3. On a narrow screen open **Workspace menu → Customer runners**. The device receipts and recovery instructions use the same account and grants as the desktop view.

## Evidence and remaining gates

The production build checks the OpenAPI client, types, lint and compressed-size budgets. The Edge regression suite uses synthetic HTTP responses. The separate [signed-in test](../../frontend/tools/qualify-p11.mjs) creates one private synthetic revision, exports it, inspects the actual agent queue and opens the device view. It requires local qualification account variables. It does not create a provider task or publish a document.

The owner was invited to try the editing and approval journeys. No participant observations have been recorded yet. Screen-reader-facing names and structure were checked through Edge’s accessibility tree. Spoken Narrator/VoiceOver output and native devices remain unverified. P8 and P13–P16 screens must be qualified when available. These gates remain open in the product roadmap.
