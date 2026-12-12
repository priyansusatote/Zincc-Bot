# 099 · When an animation shares a screen with real work

**Implemented and evaluated locally** · Browser rendering, event lifetimes, focus and accessibility.

## How it works

- `Sculpture.tsx` generates a closed tube along a 3D curve. The vertex shader constructs its cross sections, the fragment shader shades reflections, and the depth buffer hides the far side. Pointer input changes two angles without rerendering React. CSS keeps the local fallback visible until the first draw.
- `Feedback.tsx` separates the browser motion preference from the user's pause switch. The stricter setting wins. Resize, visibility and preference changes cancel the old frame before scheduling another. The sound button creates a Web Audio context on demand. A click tone means input was received. Only the server can confirm an external action.
- `ThreadIndex.tsx` uses the loaded snapshot and a native modal. In early tests a turn could have keyboard focus while still offscreen. `Conversations.tsx` now lets the modal close before moving focus and scrolling in the next animation frame. The test asserts both focus and visibility, then checks the original draft.

## Verification and cost

Edge coverage includes a 12-question thread, muted startup, oscillator creation, reduced motion, missing WebGL and narrow layout. The production build measured 96.3 KiB initial JavaScript, 2.0 KiB lazy scene code and 15.6 KiB base CSS, all gzipped. The new limits are 98, 3 and 17 KiB respectively. Larger bundles and GPU work are real costs. File sizes alone cannot predict frame rate or battery drain.

**Exercise** · Pause motion while the scene is visible, switch tabs and come back. Inspect the browser performance timeline. Which events require one fresh frame even when continuous animation is disabled?
