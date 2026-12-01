# Restoring an agent control plane

**Implemented and experimentally evaluated.** A successful restore can still put a user at risk. A snapshot can contain a valid-looking grant that an operator revoked later, or a run whose external effect already happened. The drill restores a custom-format archive into a fresh database with no dispatcher, compares IDs and states, reapplies a later revocation, and verifies that an ambiguous run stays ambiguous.

RTO is elapsed time to usable, reconciled service. RPO is the latest point from which data can be recovered. A 2-second synthetic restore establishes neither a production RTO nor a backup schedule. Workflow history, identity, keys and artifact backups matter in a full recovery. [Drill](../../tools/qualify_release_db.py)
