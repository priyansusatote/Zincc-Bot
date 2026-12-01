\set ON_ERROR_STOP on
-- One bounded batch, for one workspace. Re-run while DELETE reports 1000.
WITH expired AS (
 SELECT e.sequence FROM zincc.workspace_admin_event e
 LEFT JOIN zincc.workspace_operations p USING(workspace_id)
 WHERE e.workspace_id=:'workspace'::uuid
 AND e.occurred_at < statement_timestamp()-make_interval(days=>coalesce(p.audit_days,90))
 ORDER BY e.occurred_at LIMIT 1000 FOR UPDATE OF e SKIP LOCKED
)
DELETE FROM zincc.workspace_admin_event e USING expired WHERE e.sequence=expired.sequence;
