# 0023. Enforce agent admission at commit and isolate the offline control plane

Accepted for the local release on 1 December 2026.

**Problem.** Two API replicas or parallel team children can both observe one remaining slot. Retrying an already accepted run must still return its ID. An offline workbench also needs a reachable identity provider whose issuer URL is identical inside Spring and in the browser.

**Decision.** V19 charges an actual inserted agent run in the same PostgreSQL transaction as its outbox entry. A workspace row serializes increments. A failed insertion, rolled-back team, or idempotent replay consumes zero additional slots. A missing configured limit preserves existing behavior. The management plane is an authenticated database operator. The application login cannot edit quotas or read administrative audit history.

The local release ships a checksummed image archive, the same Flyway migrations as the application, and a separate one-shot migrator. The API runs with a restricted login. Keycloak, PostgreSQL and Spring share an internal network namespace. A fixed-upstream reverse proxy publishes the browser endpoints on host loopback. The proxy is the only service on the ingress bridge. Login codes are excluded from its access logs.

**Alternatives and consequences.** An API-only counter would leave additional insert paths and transaction rollback to reconcile. A Redis reservation would require compensation across two stores. The database choice adds a hot row for very busy workspaces. The daily ceiling covers agent-run admissions, including team children. Model tokens, invoices and independent routine queues have separate accounting.

Publishing ports directly on the internal Docker network failed on the tested Desktop engine. A fixed ingress adds one image and two sockets while preserving the runtime's outbound boundary. The offline install targets a trusted single host. A publisher signature, separate trust domains on different hosts and an HA identity deployment require their own qualification.
