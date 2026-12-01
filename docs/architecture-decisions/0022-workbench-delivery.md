# 0022. Package the P11 workbench with Spring

**Context.** Chat, approvals and document editing share an authenticated session. The tools have different download costs. Someone signing in to read an issue should not have to load the Studio editor.

**Decision.** Ship a responsive web client in the existing Spring Boot package. Load each tool view on first navigation. Keep the chat thread mounted during ordinary navigation so its draft and replay cursor survive. The build follows Vite’s static dependency graph from the HTML entry, compresses the emitted bytes and enforces the startup budget. It measures deferred JavaScript and other assets separately. Each tool has loading feedback and a failed-load recovery screen.

**Alternatives.** Shipping all tools eagerly avoids a first-navigation request. A desktop wrapper or mobile package adds signing, updates, device permissions and distribution work before it delivers new functionality. An offline service worker would require a design for private cached data, logout and revocation. Keep native work in P13.

**Consequences.** Loading a tool for the first time depends on the server being reachable. Gzip byte counts bound download size under compression. CPU, network latency, real-device rendering time and human accessibility require separate measurements. [Verification](../phases/p11-workbench.md)
