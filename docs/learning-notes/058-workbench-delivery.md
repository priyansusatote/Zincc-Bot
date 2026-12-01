# Measure what the first screen downloads

**Implemented — delivery budgets and accessible navigation.** A folder-size total cannot tell you whether a chat user downloads the video editor. The build starts at the HTML entry in the Vite manifest and follows static imports once per chunk. Deferred imports count toward a separate total. The browser regression also checks the network boundary when Studio opens. [Build check](../../frontend/tools/check-workbench-budget.mjs)

**Budget.** Initial JavaScript has a 95 KiB gzip ceiling, all JavaScript 220 KiB, stylesheets 12 KiB, and the companion 40 KiB on disk. The measured production build used approximately 83.4, 163.8, 6.4 and 28.8 KiB respectively. These are build measurements rather than end-user latency percentiles.

**Accessibility.** Edge checks the actual computed colors of a pending review label and its approval button against a 4.5:1 text contrast threshold in both themes. A keyboard walkthrough checks focus after modal dismissal, tool navigation and jumping to an artifact preview. The accessibility snapshot includes the preview heading and the save button. This sample leaves wider screen-reader and contrast coverage open. [W3C contrast criterion](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [Packaging decision](../architecture-decisions/0022-workbench-delivery.md)
