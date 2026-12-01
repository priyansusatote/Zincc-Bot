# Operator authority and retention

**Implemented.** OIDC identifies a principal. A membership row grants that principal access to one workspace. The operator script locks the workspace before changing membership, so two cooperating administrators cannot simultaneously remove the last two owners. A membership change and its audit event commit together.

Audit export includes operator identity and role or policy changes. It excludes the user's task text. Operators sharing one database login cannot be distinguished by the database audit. Use separate named operator identities where attribution matters. Retention is an explicit, bounded operator job so cleanup cannot monopolize the table. [Operator commands](../modules/p12-operator-guide.md#team-administration)
