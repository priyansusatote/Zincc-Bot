# 079 · Keep the right draft alive

**Implemented and evaluated** — React component lifetime, explicit data transfer and responsive rendering.

Opening a schedule used to unmount the preview. React consequently discarded edits in the reply editor. Now `MorningSetup` hides the preview while the schedule is open. Going back restores the editor without another model call. Changing the source list or model deliberately removes the old review so it cannot be scheduled with different inputs.

The chat text lives in `Conversations`, above the focused setup view. The shortcut asks for a target list without including that text. Only the preview action sends the selected account IDs and review model. Neither draft is stored in browser storage.

Edge tests exercised both entry points, returning to edited text, changing the route, and layout at 375 pixels. This protects navigation within the view. Closing setup or reloading still discards reply edits.
