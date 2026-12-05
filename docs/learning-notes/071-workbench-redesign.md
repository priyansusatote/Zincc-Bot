# Designing around a task in progress

[Desktop workspace](../design/workbench-dec04-desktop.webp) · [Phone workspace](../design/workbench-dec04-phone.webp)

**Implemented and locally evaluated.** The signed-in workspace exposes launch actions from the capabilities returned by Spring. After someone chooses a model, that selection belongs to the mounted workspace. An unsent message belongs to its thread. Opening a new conversation clears the message and keeps the model. Changing workspaces drops both.

**Navigation.** Apps, Routines and Receipts reuse the existing connector response and its refresh cycle. Switching between them preserves the account form. The agent workspace places setup before run history and links directly to activity and decisions. Search supports arrow keys, Enter and Escape. In a long chat, scrolling up suspends automatic following and exposes **Latest reply**.

**Design and delivery.** The launch screen and sign-in reuse a single 59.5 KiB WebP illustration. Inter and the existing icons remain bundled for disconnected use. The build checks the artwork against a 70 KiB limit. Compressed startup JavaScript measured 87.8 KiB against the existing 95 KiB limit. Motion follows the device preference.

**Verification and limits.** Edge exercised 29 browser journeys, including account form preservation, keyboard search after reopening the dialog, scrolling back to the latest reply and clearing model choice on workspace change. A signed-in localhost check opened Routines and Receipts, focused run activity and returned to an unsent chat draft. The phone capture uses an emulated viewport. Physical mobile-device and independent usability testing remain open.

**Artwork provenance.** Built-in image generation produced [the landscape](../../frontend/src/assets/zincc-landscape.webp). The generation prompt was:

> A panoramic 3D editorial landscape illustration for Zincc, a personal AI workbench. A sculptural green valley made of hundreds of thin stacked contour-cut paper and brushed metal sheets. Rolling ribbon ridgelines sweep diagonally from the bottom right toward a small glowing pale peach sun just above a far ridge on the right. Distant sage mist. Deep nearly black forest green at the entire left third for an app heading overlay; concentrate detail, daylight and pale mint layered highlights on the right. Impossibly precise tactile layered edges, subtle paper grain, sophisticated architectural model photography, beautiful geological forms. Wide horizontal banner composition, deliberately low horizon. Full bleed. No people, buildings, logos, words, typography, UI, borders or watermark.
