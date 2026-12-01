# One identity across screen sizes

**Implemented and evaluated locally.** The workbench reuses theme variables for text, surfaces, action buttons, review states and spacing. CSS changes the layout at narrow widths. Status labels still convey the meaning with color removed. The original companion uses a single transparent WebP. Its short entrance respects reduced motion and its empty alternative text keeps decorative art out of screen-reader navigation.

**Walkthrough.** Find in workspace searches only the loaded workspace’s enabled destinations and conversation titles. A native dialog handles modal focus and Escape. Enter opens the first match. The destination region receives focus after navigation so a keyboard user can continue there. [Search implementation](../../frontend/src/WorkspaceSearch.tsx) · [Theme and layout](../../frontend/src/workbench-polish.css)

**Image provenance.** Built-in ImageGen generated the original image; the bundled asset is a 320 × 320 WebP encoding of the transparent output. The earlier 3D Fluffy reference could not be inspected through the research tool. No vendor mascot asset was used. [Shipped companion](../../frontend/src/assets/zincc-companion.webp)

Generation prompt:

> Stylized-concept product mascot, single centered original soft sculptural creature for Zincc, a thoughtful personal assistant. A tiny asymmetrical rounded pebble with deeply textured short cobalt-indigo plush fur, two small polished charcoal bead eyes with warm highlights, two tiny rounded feet, one folded mint fabric fin high on its left side and one little ear nub. Warm curious expression, upright three-quarter pose. High-end studio macro product photograph, tactile detail, soft rim lighting readable on dark and light UI, compact recognizable silhouette, full body visible, medium close-up, fill square frame leaving a small margin. Transparent background, no floor, no letters, no logos, no accessories or UI.
