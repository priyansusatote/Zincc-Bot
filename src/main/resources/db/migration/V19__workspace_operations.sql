-- Operator-owned. The runtime can neither edit limits nor read administrative history.
CREATE TABLE zincc.workspace_operations (
 workspace_id uuid PRIMARY KEY REFERENCES zincc.workspace,
 daily_run_limit integer CHECK (daily_run_limit >= 0),
 audit_days integer NOT NULL DEFAULT 90 CHECK (audit_days BETWEEN 1 AND 3650),
 usage_day date NOT NULL DEFAULT ((statement_timestamp() AT TIME ZONE 'UTC')::date),
 admitted bigint NOT NULL DEFAULT 0 CHECK (admitted >= 0)
);
INSERT INTO zincc.workspace_operations(workspace_id,admitted)
 SELECT workspace_id,count(*) FROM zincc.agent_run
 WHERE created_at >= date_trunc('day',statement_timestamp(),'UTC') GROUP BY workspace_id;

CREATE FUNCTION zincc.admit_agent_run() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE today date := (statement_timestamp() AT TIME ZONE 'UTC')::date;
BEGIN
 INSERT INTO zincc.workspace_operations AS p(workspace_id,usage_day,admitted)
 VALUES (NEW.workspace_id,today,1)
 ON CONFLICT(workspace_id) DO UPDATE SET usage_day=greatest(p.usage_day,today),
   admitted=(CASE WHEN p.usage_day>=today THEN p.admitted ELSE 0 END)+1
 WHERE p.daily_run_limit IS NULL OR
   (CASE WHEN p.usage_day>=today THEN p.admitted ELSE 0 END)<p.daily_run_limit;
 IF NOT FOUND THEN
   RAISE EXCEPTION USING ERRCODE='ZQ001',MESSAGE='Workspace daily agent run limit reached';
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION zincc.admit_agent_run() FROM PUBLIC;
-- AFTER INSERT excludes ON CONFLICT DO NOTHING retries. A rejection rolls back the entire team.
CREATE TRIGGER admit_agent_run AFTER INSERT ON zincc.agent_run
 FOR EACH ROW EXECUTE FUNCTION zincc.admit_agent_run();

CREATE TABLE zincc.workspace_admin_event (
 sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 workspace_id uuid NOT NULL REFERENCES zincc.workspace,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 operator_name name NOT NULL DEFAULT session_user,
 action text NOT NULL, subject uuid, old_value jsonb, new_value jsonb
);
CREATE INDEX workspace_admin_history ON zincc.workspace_admin_event(workspace_id,occurred_at);
CREATE FUNCTION zincc.record_admin_event() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_TABLE_NAME='workspace_membership' THEN
   INSERT INTO zincc.workspace_admin_event(workspace_id,action,subject,old_value,new_value)
   VALUES(coalesce(NEW.workspace_id,OLD.workspace_id),'membership.'||lower(TG_OP),
          coalesce(NEW.principal_id,OLD.principal_id),to_jsonb(OLD.role),to_jsonb(NEW.role));
 ELSE
   IF TG_OP='INSERT' AND NEW.daily_run_limit IS NULL AND NEW.audit_days=90 THEN RETURN NULL; END IF;
   INSERT INTO zincc.workspace_admin_event(workspace_id,action,old_value,new_value)
   VALUES(NEW.workspace_id,'policy.changed',
     jsonb_build_object('limit',OLD.daily_run_limit,'days',OLD.audit_days),
     jsonb_build_object('limit',NEW.daily_run_limit,'days',NEW.audit_days));
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER membership_history AFTER INSERT OR UPDATE OR DELETE ON zincc.workspace_membership
 FOR EACH ROW EXECUTE FUNCTION zincc.record_admin_event();
CREATE TRIGGER policy_created AFTER INSERT ON zincc.workspace_operations
 FOR EACH ROW EXECUTE FUNCTION zincc.record_admin_event();
CREATE TRIGGER policy_changed AFTER UPDATE OF daily_run_limit,audit_days ON zincc.workspace_operations
 FOR EACH ROW WHEN (OLD.daily_run_limit IS DISTINCT FROM NEW.daily_run_limit OR OLD.audit_days<>NEW.audit_days)
 EXECUTE FUNCTION zincc.record_admin_event();
