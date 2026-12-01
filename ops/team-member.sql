\set ON_ERROR_STOP on
-- Provision the OIDC principal first. role accepts owner, member or remove.
BEGIN;
SELECT set_config('zincc.admin_workspace', :'workspace', true),
       set_config('zincc.admin_subject', :'principal', true),
       set_config('zincc.admin_role', :'role', true);
DO $$
DECLARE w uuid := current_setting('zincc.admin_workspace')::uuid;
        p uuid := current_setting('zincc.admin_subject')::uuid;
        r text := current_setting('zincc.admin_role');
BEGIN
 PERFORM id FROM zincc.workspace WHERE id=w FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown workspace'; END IF;
 IF r NOT IN ('owner','member','remove') THEN RAISE EXCEPTION 'Unknown role'; END IF;
 IF r <> 'owner' AND EXISTS(SELECT FROM zincc.workspace_membership WHERE workspace_id=w AND principal_id=p AND role='owner')
 AND NOT EXISTS(SELECT FROM zincc.workspace_membership WHERE workspace_id=w AND principal_id<>p AND role='owner')
 THEN RAISE EXCEPTION 'Assign another owner first'; END IF;
 IF r='remove' THEN DELETE FROM zincc.workspace_membership WHERE workspace_id=w AND principal_id=p;
 ELSE
  INSERT INTO zincc.workspace_membership VALUES(w,p,r) ON CONFLICT(workspace_id,principal_id)
  DO UPDATE SET role=excluded.role WHERE workspace_membership.role<>excluded.role;
 END IF;
END $$;
COMMIT;
