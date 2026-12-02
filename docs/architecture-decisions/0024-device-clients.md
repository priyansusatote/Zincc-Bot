# 0024. Keep browser sessions and desktop input grants separate

Accepted on 2 December 2026 for the local Windows distribution.

**Problem.** A signed-in person may work from several devices. A browser session authorizes workspace reads and approvals. Moving the pointer or writing a local file requires a separate grant on the device doing the work.

**Decision.** Install the existing workbench as a web app. Keep sign-in, model selection, progress, approvals and account switching in Spring's existing browser session. Serve the public offline recovery page from a scoped service worker. Keep private transcripts, pairing codes and API responses out of service-worker caches. The native desktop companion starts a paired foreground runner. Its device credential stays in the runner process. V20 stores a Paint capability on the enrolled device. The broker accepts one fixed operation, and the driver chooses the document name, validates the foreground canvas and verifies the saved file locally.

The browser extension gets temporary access to the selected tab after a toolbar gesture. A one-use ticket delivers reviewed text to a particular local workbench tab. A second confirmation identifies the destination account and workspace. Imported text becomes an editable draft with automatic app discovery disabled.

**Alternatives.** Embedding sign-in in a desktop webview adds a second cookie store and a separate logout path. Giving the browser extension persistent site permissions would allow page access outside the sharing gesture. Sending generic pointer commands to a customer device would make it difficult to enforce a Paint-only grant or verify the result.

**Consequences.** The web client can update with the server. The companion and extension have separate release lifecycles. This design relies on a trusted device owner and an interactive Windows session. A compromised local process already running as that user is outside the isolation provided by this runner. Offline sessions can recover connectivity. Closed-app push, store distribution, other native app drivers and full-duplex voice need separate qualification.
