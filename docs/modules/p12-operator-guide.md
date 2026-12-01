# Operate the P12 local release

## Install or update

The core distribution includes Spring with the built workbench, its matching schema, PostgreSQL, Keycloak and a loopback reverse proxy. Start with Docker using Linux amd64 containers, Compose and Python 3.12+. The connected build machine needs the repository's pinned JDK, Maven and frontend build from the README. Build the frontend before packaging the workbench.

1. On the build machine cache the exact service images listed in `BASES` in `tools/offline_release.py` and the Temurin image named in `ops/offline/Dockerfile` using `docker pull <digest-reference>`. Run the commands below. The packer takes a **new** output directory and prints the manifest SHA-256.
2. Transfer the bundle, plus the loader from the trusted source revision. Communicate the manifest digest separately. The loader verifies every payload before Docker imports any image. Choose a separate private install directory outside the bundle. On Windows restrict this directory's ACL to the operator. Store its generated secrets in your password manager.
3. For an upgrade take a backup, stop the old stack with `down` (preserve volumes), and copy its private `.env` into a new, otherwise empty installation directory before loading. Keep the Compose project name and Docker context fixed so PostgreSQL reopens the same named volume. Keep the previous bundle and install directory until the rollback window closes.

```powershell
.\mvnw.cmd -o -Pworkbench verify
python tools/offline_release.py pack target/release-bundle --jar target/zincc-control-plane-0.1.0-SNAPSHOT.jar
python tools/offline_release.py load target/release-bundle --manifest-sha256 <trusted-digest> --install-dir target/release-install
cd target/release-install
docker compose --env-file .env --env-file image.env -p zincc-local up -d --pull never
```

The workbench is at **http://127.0.0.1:19870/workbench/**. The local identity console is at **http://127.0.0.1:19871**. The existing developer workbench uses port 8080 and its own data. The offline release starts without cloud routes, OAuth connectors, a Temporal worker or a generative model. Its login, workspace membership and conversation persistence are local. For a connected team deployment use a managed HTTPS issuer and secure cookies as described in the [OIDC setup](browser-sessions.md).

**First account.** Sign in to the local identity console as `admin` with the generated `ZINCC_ADMIN_PASSWORD`. In the `zincc` realm create the user, set their password and copy the user's subject ID. From the install directory pipe `provision-personal.sql` into the bundled PostgreSQL client as shown. This creates one identity, principal and owner workspace in a transaction. Save the returned workspace and principal IDs. A duplicate identity rolls back. The runtime service login remains separate.

```powershell
Get-Content -Raw provision-personal.sql | docker compose --env-file .env --env-file image.env -p zincc-local exec -T db psql -X -U postgres -d zincc -v issuer=http://127.0.0.1:19871/realms/zincc -v subject=<idp-subject> -v name=Personal
```

**Optional CPU chat.** The qualified trial used Ollama 0.40.18 and `lfm3:1.7b-q4_K_M`. On this PC the preloaded named volume is `zincc-p12-lfm-q4`. For another host, transfer the Ollama runtime and the preloaded model files separately. Verify both against their recorded digests and retain the model license. Place the Ollama `models` subtree in a named volume and tag the verified runtime image `zincc-offline-ollama:0.40.18`. The runtime digest is `sha256:1cabd20e1762a7a8444bf4a7110b346d923cd77ab6c97c984434140638c913ec`. Set `ZINCC_MODEL_VOLUME` and `ZINCC_LOCAL_MODEL` in the private install environment and add `-f compose.yaml -f model.yaml` to the Compose command. The overlay mounts only the weights subtree read-only, uses one sequence, an 8K context, four CPU cores and a 3 GiB limit. Public research and cloud model fallback are disabled. [Live CPU measurements](../research/p12-local-model.md)

The optional model trial checks the provider's native tool call and schema response. The generic local chat route advertises text and streaming. Extending its permissioned tool catalog requires separate Zincc integration.

**Qualification scripts.** `python tools/qualify_offline.py <private-install-dir> --previous-jar <prior-workbench.jar>` creates a disposable project and performs real Chromium sign-in before and after switching binaries. Install the repository's locked frontend dependencies for Playwright and select an installed channel via `ZINCC_BROWSER_CHANNEL`. Add `--model-volume zincc-p12-lfm-q4` to exercise a genuine authenticated model turn. Run `python tools/qualify_local_model.py` for the eight provider-level probes. Keep ports 19870 and 19871 free for the drill. For V19 upgrades, quiesce agent admission while backfilling that day's quota.

## Team administration

Run the following scripts through the same operator psql connection. In a managed deployment authenticate with the schema owner under a named operator login. Use psql's `-v key=value` bindings. The privileged operator can act across workspaces. The workspace UUID is required on every operation.

| Script | Variables | Effect |
| --- | --- | --- |
| `team-member.sql` | workspace, principal, role | Assign owner/member or remove an existing principal. Locks the workspace and preserves its last owner. Session membership is checked on subsequent requests. |
| `team-policy.sql` | workspace, daily_limit, audit_days | Set the UTC-day agent-run ceiling. Zero pauses admissions, an empty limit removes the ceiling. Audit retention accepts 1–3650 days. |
| `audit-export.sql` | workspace | CSV to stdout ordered by event sequence. Includes operator login, subject UUID and policy/role changes. Use psql `-q` when redirecting. |
| `audit-expire.sql` | workspace | Deletes up to 1,000 expired administration events. Run daily from the operator scheduler and repeat until the batch is smaller. Default retention is 90 days. |

Audit retention applies to administrative metadata. Conversations, uploaded documents, derived indexes, external receipts, IdP records and backups have separate lifecycles. A physical backup may still contain previously deleted data. Keep encrypted backups with an expiry date, restrict access and maintain an independent deletion/revocation log before accepting real customer data.

## Recovery and support

| Symptom | Operator action and evidence to retain |
| --- | --- |
| Workspace returns 429 on a new agent run | Check `usage_day, admitted, daily_run_limit` in `zincc.workspace_operations` for that workspace. Retry the original request ID after ambiguous delivery. A new ID requests another slot. |
| Provider is unavailable or throttled | Check route ID, sanitized failure and retry-after. Suspend the routine or reduce admission. An external write with an unknown result needs provider-side receipt reconciliation before another attempt. |
| User removed or credential compromised | Revoke the IdP session and affected connector, remove workspace membership, revoke device grants, reconcile outstanding work. Preserve only IDs, timestamps, revisions and outcomes in the incident record. |
| Code rollout fails | Stop dispatchers. Retain the current DB. Start the prior image if its schema and workflow compatibility have been tested. Re-enable workers after checking the outstanding work and ledger. |
| Database loss | Restore into a **new, isolated** database with schedulers, webhooks and runners disconnected. Restore required roles, encrypted key material and the matching identity backup. Compare tenant counts, receipts, unknown actions, outbox and access projections to the snapshot. Reapply subsequent deletion/revocation records before any dispatcher starts. |
| Lost runner or unexpected outbound activity | Revoke the pairing, stop the worker, inspect policy and logs by opaque IDs, then requalify the route. Keep the offline API, identity service and DB off the ingress network. |

**Backup procedure.** Use a protected PostgreSQL client connection and the deployment's secret store. Write a custom-format `pg_dump -Fc -f <archive> <database>` for the product and identity databases. Back up global roles separately in encrypted storage, or provision equivalent roles before restoring grants. Hash and protect each archive. Restore with `pg_restore --exit-on-error --single-transaction -d <fresh-quarantine-database> <archive>`. For a consistent multi-service recovery point quiesce writers and archive the matching Temporal persistence, artifact store, keys and revocation journal. The product-only drill is reproducible with `python tools/qualify_release_db.py`. Hosted RPO requires monitored backup/WAL cadence and an independent recovery site.

**Support handoff.** Include the release manifest digest, enabled profiles, last successful migration, workspace/run IDs, timestamps with zone and the last confirmed external receipt. Exclude cookies, tokens, transcripts, mail subjects, provider payloads and raw uploaded documents.
