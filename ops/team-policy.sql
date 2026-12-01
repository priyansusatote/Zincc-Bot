\set ON_ERROR_STOP on
-- psql -v workspace=UUID -v daily_limit=100 -v audit_days=90 -f ops/team-policy.sql
-- An empty daily_limit removes the cap. Zero pauses new agent runs.
INSERT INTO zincc.workspace_operations(workspace_id,daily_run_limit,audit_days)
VALUES (:'workspace'::uuid,nullif(:'daily_limit','')::int,:'audit_days'::int)
ON CONFLICT(workspace_id) DO UPDATE SET daily_run_limit=excluded.daily_run_limit,audit_days=excluded.audit_days;
